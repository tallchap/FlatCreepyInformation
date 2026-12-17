"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight, ExternalLink, Play, Scissors, Search } from "lucide-react";
import { editorHref } from "@/lib/editor-link";
import { avatarColor, displayDate, initials } from "@/components/browse/utils/presentation";
import browse from "@/components/browse/browse.module.css";
import styles from "./ai-risk.module.css";

export type AiRiskQuote = {
  id: string;
  text: string;
  prompt: string;
  stance: "alarmed" | "concerned";
  start: number;
  end: number;
  quoteStart: number;
  transcript: string;
};
export type AiRiskVideo = { id: string; title: string; channel: string; published: string; quotes: AiRiskQuote[] };
export type AiRiskPerson = { name: string; role: string; group: string; videos: AiRiskVideo[] };
export type AiRiskData = { groups: string[]; people: AiRiskPerson[]; videosSearched: number; built: string };

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
}

export function AiRiskQuotes({ data }: { data: AiRiskData }) {
  const [group, setGroup] = useState("All");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const people = useMemo(() => data.people
    .filter((p) => group === "All" || p.group === group)
    .map((p) => {
      if (!q || `${p.name} ${p.role}`.toLowerCase().includes(q)) return p;
      const videos = p.videos
        .map((v) => ({ ...v, quotes: v.quotes.filter((x) => `${x.text} ${x.prompt} ${v.title} ${v.channel}`.toLowerCase().includes(q)) }))
        .filter((v) => v.quotes.length);
      return videos.length ? { ...p, videos } : null;
    })
    .filter((p): p is AiRiskPerson => !!p), [data.people, group, q]);
  const quoteCount = (list: AiRiskPerson[]) => list.reduce((n, p) => n + p.videos.reduce((m, v) => m + v.quotes.length, 0), 0);
  const groupCounts = useMemo(() => new Map(data.groups.map((g) => [g, data.people.filter((p) => p.group === g).length])), [data]);

  return <div className={browse.directory}>
    <header className={browse.directoryHeader}>
      <h1>What people say about AI extinction risk</h1>
      <p>{quoteCount(data.people)} clips from {data.people.length} people, in their own words. Each one is a direct, first-person statement of the speaker&apos;s own concern about AI existential risk, cut from the {data.videosSearched.toLocaleString()} videos in the Snippy library that discuss it. Click a quote to open the clip.</p>
    </header>
    <div className={browse.toolbar}>
      <span className={browse.eyebrow}>Who</span>
      <div className={`${browse.segmented} ${styles.groupFilter}`} role="group" aria-label="Filter by group">
        {["All", ...data.groups].map((g) => <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>
          {g}{g !== "All" && <span className={styles.groupCount}>{groupCounts.get(g)}</span>}
        </button>)}
      </div>
      <label className={`${browse.librarySearch} ${styles.search}`}>
        <Search size={14} aria-hidden="true" />
        <input type="search" placeholder="Search names, quotes, shows" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search quotes" />
      </label>
      <span className={browse.resultCount}>{people.length} people · {quoteCount(people)} clips</span>
    </div>

    {data.groups.filter((g) => people.some((p) => p.group === g)).map((g) => <section key={g} className={styles.group}>
      <h2 className={styles.groupHeading}>{g}</h2>
      {people.filter((p) => p.group === g).map((p) => <article key={p.name} className={styles.person} id={p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}>
        <div className={styles.personHeader}>
          <span aria-hidden="true" className={browse.avatar} style={{ backgroundColor: avatarColor(p.name) }}>{initials(p.name)}</span>
          <div><h3>{p.name}</h3>{p.role && <p>{p.role}</p>}</div>
        </div>
        <div className={browse.videoCard}>
          {p.videos.map((v) => <VideoWithClips key={v.id} video={v} />)}
        </div>
      </article>)}
    </section>)}
    {!people.length && <div className={browse.empty}><p>No quotes match “{query}”.</p></div>}

    <footer className={styles.method}>
      <strong>How these were chosen.</strong> Every quote is a direct, first-person statement by the named speaker of their own
      belief or worry that AI could kill or permanently disempower humanity. Questions, anecdotes, descriptions of what others
      think, quotes of other people, and vague language were excluded. Each was checked by independent reviewers against the
      surrounding transcript. Quotes are lightly edited for readability: filler words are removed, <em>[brackets]</em> only name
      a referent or the question being answered, and <em>[...]</em> marks a cut. The exact transcript under each quote covers
      the whole clip, including the question. Dates are the video&apos;s publish date. Built {data.built}.
    </footer>
  </div>;
}

function VideoWithClips({ video }: { video: AiRiskVideo }) {
  const [open, setOpen] = useState(true);
  const n = video.quotes.length;
  return <div className={browse.videoGroup}>
    <div className={browse.videoRow} data-expanded={open}>
      <Link className={browse.videoLink} href={editorHref(video.id)}>
        <span className={browse.thumbnail}><Image src={`https://img.youtube.com/vi/${video.id}/mqdefault.jpg`} alt="" width={120} height={68} /></span>
        <span className={browse.videoInfo}><strong>{video.title}</strong><span>{video.channel}</span></span>
        <span className={browse.date}>{displayDate(video.published)}</span>
      </Link>
      <button className={browse.snippetBadge} aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`${open ? "Hide" : "Show"} ${n} clips from ${video.title}`}>
        <Scissors size={12} /><span>{n} {n === 1 ? "clip" : "clips"}</span><ChevronRight size={11} style={{ transform: open ? "rotate(90deg)" : undefined }} />
      </button>
    </div>
    {open && <div className={`${browse.nestedSnippets} ${styles.clips}`}>
      {video.quotes.map((x) => <div key={x.id} className={styles.clip} data-stance={x.stance}>
        <Link className={styles.clipLink} href={editorHref(video.id, x.start, x.end)}>
          <span className={browse.playDot}><Play size={10} fill="currentColor" /></span>
          <span className={styles.quote}>
            {x.prompt && <span className={styles.prompt}>[{x.prompt}]: </span>}“{x.text}”
          </span>
        </Link>
        <div className={styles.clipMeta}>
          <span className={styles.range}>{clock(x.start)}–{clock(x.end)} · {clock(x.end - x.start)}</span>
          <Link href={editorHref(video.id, x.start, x.end)}>Open clip in Snippy</Link>
          <a href={`https://www.youtube.com/watch?v=${video.id}&t=${Math.floor(x.start)}s`} target="_blank" rel="noopener noreferrer">YouTube <ExternalLink size={10} /></a>
          <details className={styles.transcript}>
            <summary>Exact transcript</summary>
            <p>{x.transcript}</p>
          </details>
        </div>
      </div>)}
    </div>}
  </div>;
}
