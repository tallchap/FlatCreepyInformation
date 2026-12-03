import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('./transcript-store.ts',import.meta.url),'utf8')
  .replace(/import \{ BQ_PROJECT, BQ_DATASET \} from "@\/lib\/bigquery-schema";/,'const BQ_PROJECT="youtubetranscripts-429803";const BQ_DATASET="reptranscripts";');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {buildSegmentRows,replaceTranscriptSql,replaceTranscript,REPLACE_TRANSCRIPT_TYPES,DEFAULT_TRANSCRIPT_TABLES,REPLACE_RETRY,isTransactionConflict}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));

test('segment rows keep the app shape: padded ids, next-start end times, last end null',()=>{
  const rows=buildSegmentRows('abcdefghijk',[{start:0.5,text:'one'},{Start:'2',Text:'two'},{start:4,text:3}]);
  assert.deepEqual(rows.map(r=>r.segment_id),['abcdefghijk:00000','abcdefghijk:00001','abcdefghijk:00002']);
  assert.deepEqual(rows.map(r=>[r.segment_index,r.line_index]),[[0,0],[1,1],[2,2]]);
  assert.deepEqual(rows.map(r=>r.end_sec),[2,4,null]);
  assert.deepEqual(rows.map(r=>r.text),['one','two','3']);
});
test('a missing or garbage start never becomes NaN',()=>{
  const rows=buildSegmentRows('abcdefghijk',[{start:'x',text:'a'},{text:'b'}]);
  assert.equal(rows[0].start_sec,null);assert.equal(rows[0].end_sec,null);assert.equal(rows[1].start_sec,0);
});
test('the write is one transaction that replaces segments and asserts exact counts',()=>{
  const sql=replaceTranscriptSql();
  assert.match(sql,/^\s*BEGIN TRANSACTION;/);assert.match(sql,/COMMIT TRANSACTION;\s*$/);
  assert.match(sql,/MERGE `youtubetranscripts-429803\.reptranscripts\.youtube_videos`/);
  assert.match(sql,/DELETE FROM `youtubetranscripts-429803\.reptranscripts\.youtube_transcript_segments` WHERE video_id = @video_id/);
  assert.match(sql,/ASSERT \(SELECT COUNT\(\*\) FROM `[^`]+youtube_videos` WHERE video_id = @video_id\) = 1/);
  assert.match(sql,/= COALESCE\(ARRAY_LENGTH\(@segments\), 0\)/,"an empty array binds as NULL");
  assert.ok(sql.indexOf('DELETE FROM')<sql.indexOf('INSERT INTO'));
  assert.doesNotMatch(sql,/vitrupo|caption_timing_process|grading_timestamp/,'columns owned by other jobs are left alone');
});
test('table names are validated before they reach SQL',()=>{
  assert.throws(()=>replaceTranscriptSql({videos:'p.d.t; DROP TABLE x',segments:'p.d.s'}),/Invalid table identifier/);
  assert.match(replaceTranscriptSql({videos:'p-1.d.v',segments:'p-1.d.s'}),/`p-1\.d\.v`/);
});
test('replaceTranscript sends typed params so null fields and empty transcripts bind',async()=>{
  const calls=[];const fake={query:async o=>{calls.push(o);return [[]]}};
  const video={video_id:'abcdefghijk',video_title:null,channel_name:'c',published_date:'2026-01-02',youtube_link:null,video_length:null,speaker_source:'A, B',created_time:'2026-10-04T00:00:00.000Z'};
  await replaceTranscript(fake,video,[]);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].params,{...video,video_source:null,segments:[]});
  assert.equal(calls[0].types,REPLACE_TRANSCRIPT_TYPES);
  assert.equal(calls[0].types.segments[0].end_sec,'FLOAT64');
  assert.equal(DEFAULT_TRANSCRIPT_TABLES.segments,'youtubetranscripts-429803.reptranscripts.youtube_transcript_segments');
});
test('video_source: new rows default to bunny, re-ingests keep the stored value unless one is given',async()=>{
  const sql=replaceTranscriptSql();
  assert.match(sql,/video_source = COALESCE\(@video_source, T\.video_source\)/);
  assert.match(sql,/COALESCE\(@video_source, 'bunny'\)\);/);
  const calls=[];const fake={query:async o=>{calls.push(o);return [[]]}};
  const video={video_id:'abcdefghijk',video_title:'t',channel_name:'c',published_date:'2026-01-02',youtube_link:null,video_length:'48:48',speaker_source:'A',created_time:'2026-10-24T00:00:00.000Z',video_source:'youtube'};
  await replaceTranscript(fake,video,[]);
  assert.equal(calls[0].params.video_source,'youtube');
  assert.equal(calls[0].types.video_source,'STRING');
});

const VID=(id)=>({video_id:id,video_title:null,channel_name:null,published_date:null,youtube_link:null,video_length:null,speaker_source:'A',created_time:'2026-12-03T00:00:00.000Z'});
const noSleep=async()=>{};
test('writes from one process never overlap (BigQuery aborts concurrent transactions on a table)',async()=>{
  let active=0,peak=0;const order=[];
  const fake={query:async o=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,15));order.push(o.params.video_id);active--;return [[]]}};
  await Promise.all(['a','b','c','d'].map(id=>replaceTranscript(fake,VID(id),[],undefined,noSleep)));
  assert.equal(peak,1);assert.deepEqual(order,['a','b','c','d']);
});
test('a transaction conflict is retried, then succeeds',async()=>{
  let n=0;const waits=[];
  const fake={query:async()=>{n++;if(n<3)throw new Error('Query error: Transaction is aborted due to concurrent update against table p:d.youtube_videos.');return [[]]}};
  await replaceTranscript(fake,VID('x'),[],undefined,async ms=>{waits.push(ms)});
  assert.equal(n,3);assert.equal(waits.length,2);assert.ok(waits[1]>=waits[0]*0.5);
});
test('conflict retries are bounded; other errors are not retried',async()=>{
  let n=0;const conflict={query:async()=>{n++;throw new Error('Transaction is aborted due to concurrent update')}};
  await assert.rejects(replaceTranscript(conflict,VID('y'),[],undefined,noSleep),/concurrent update/);
  assert.equal(n,REPLACE_RETRY.attempts);
  let m=0;const assertFail={query:async()=>{m++;throw new Error('expected exactly one youtube_videos row')}};
  await assert.rejects(replaceTranscript(assertFail,VID('z'),[],undefined,noSleep),/exactly one/);
  assert.equal(m,1);
});
test('a failed write does not block the next one',async()=>{
  const bad={query:async()=>{throw new Error('boom')}};const ok={query:async()=>[[]]};
  await assert.rejects(replaceTranscript(bad,VID('p'),[],undefined,noSleep),/boom/);
  await replaceTranscript(ok,VID('q'),[],undefined,noSleep);
  assert.ok(isTransactionConflict(new Error('could not serialize access')));assert.ok(!isTransactionConflict(new Error('boom')));
});
