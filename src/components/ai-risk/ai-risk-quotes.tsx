"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { ExternalLink, List, Play, Search, X } from "lucide-react";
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
  snippetUrl?: string | null;
};
export type AiRiskVideo = { id: string; title: string; channel: string; published: string; quotes: AiRiskQuote[] };
export type AiRiskPerson = { name: string; role: string; group: string; videos: AiRiskVideo[] };
export type AiRiskData = { groups: string[]; people: AiRiskPerson[]; videosSearched: number; built: string };
type Playing = { quote: AiRiskQuote; video: AiRiskVideo; person: AiRiskPerson };

export const TOCS = [
  { id: "1", name: "Sidebar" },
  { id: "2", name: "Contents box" },
  { id: "3", name: "Jump bar" },
  { id: "4", name: "Floating index" },
  { id: "5", name: "Right rail" },
] as const;

export function personSlug(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function surname(name: string) {
  const parts = name.split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : name;
}

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
}
function monthYear(date: string) {
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}
function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

export function AiRiskQuotes({ data }: { data: AiRiskData }) {
  const design = "1";
  const [toc, setToc] = useState<string>("1");
  const [active, setActive] = useState<string>("");
  const [tocHidden, setTocHidden] = useState(false);
  const [indexOpen, setIndexOpen] = useState(false);
  const [indexQuery, setIndexQuery] = useState("");
  const contentRef = useRef<HTMLDivElement>(null);
  const [group, setGroup] = useState("All");
  const [query, setQuery] = useState("");
  const [playing, setPlaying] = useState<Playing | null>(null);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("toc");
    if (t && TOCS.some((x) => x.id === t)) setToc(t);
  }, []);
  function chooseToc(id: string) {
    setToc(id);
    const url = new URL(window.location.href);
    url.searchParams.set("toc", id);
    window.history.replaceState(null, "", url);
  }
  function jump(name: string) {
    const el = document.getElementById(personSlug(name));
    if (el) { el.scrollIntoView({ behavior: "smooth", block: "start" }); history.replaceState(null, "", `#${personSlug(name)}`); }
    setIndexOpen(false);
  }
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPlaying(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing]);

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
  const byGroup = useMemo(() => data.groups.map((g) => ({ group: g, people: people.filter((p) => p.group === g) })).filter((x) => x.people.length), [data.groups, people]);
  const alphabetical = useMemo(() => [...people].sort((a, b) => surname(a.name).localeCompare(surname(b.name))), [people]);
  const letters = useMemo(() => new Set(alphabetical.map((p) => surname(p.name)[0].toUpperCase())), [alphabetical]);
  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = 190;
      let current = "";
      root.querySelectorAll<HTMLElement>("article[id]").forEach((el) => { if (el.getBoundingClientRect().top <= line) current = el.id; });
      setActive(current || root.querySelector<HTMLElement>("article[id]")?.id || "");
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame); };
  }, [people, toc]);
  useEffect(() => {
    const el = document.querySelector(`[data-toc-id="${active}"]`);
    if (el && (toc === "1" || toc === "5")) (el as HTMLElement).scrollIntoView({ block: "nearest" });
  }, [active, toc]);
  const count = (list: AiRiskPerson[]) => list.reduce((n, p) => n + p.videos.reduce((m, v) => m + v.quotes.length, 0), 0);

  const railList = <nav className={styles.rail} aria-label="People on this page">
    <p className={styles.railTitle}>{toc === "5" ? "On this page" : "Contents"}</p>
    {byGroup.map(({ group: g, people: ps }) => <div key={g} className={styles.railGroup}>
      {toc === "1" && <p className={styles.railGroupName}>{g}</p>}
      <ul>{ps.map((p) => <li key={p.name}><a href={`#${personSlug(p.name)}`} data-toc-id={personSlug(p.name)} aria-current={active === personSlug(p.name) ? "true" : undefined} onClick={(e) => { e.preventDefault(); jump(p.name); }}>{p.name}</a></li>)}</ul>
    </div>)}
  </nav>;

  return <div className={styles.root} data-design={design} data-toc={toc}>
    <div className={styles.layout}>
    {toc === "1" && <aside className={styles.railLeft}>{railList}</aside>}
    <div className={styles.page} ref={contentRef}>
      <header className={styles.hero}>
        <p className={styles.kicker}>Snippy · Collection</p>
        <h1>What people say about AI extinction risk</h1>
        <p className={styles.lede}>{count(data.people)} snippets from {data.people.length} people, in their own words.</p>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.chips} role="group" aria-label="Filter by group">
          {["All", ...data.groups].map((g) => <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
        </div>
        <span className={styles.count}>{people.length} people · {count(people)} snippets</span>
        {toc === "3" && <div className={styles.jumpBar}>
          <div className={styles.letters} role="group" aria-label="Jump to surname">
            {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((L) => <button key={L} disabled={!letters.has(L)} onClick={() => { const p = alphabetical.find((x) => surname(x.name)[0].toUpperCase() === L); if (p) jump(p.name); }}>{L}</button>)}
          </div>
          <select className={styles.jumpSelect} value="" onChange={(e) => e.target.value && jump(e.target.value)} aria-label="Jump to person">
            <option value="">Jump to person…</option>
            {byGroup.map(({ group: g, people: ps }) => <optgroup key={g} label={g}>{ps.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</optgroup>)}
          </select>
        </div>}
      </div>

      {toc === "2" && <div className={styles.contentsBox}>
        <p className={styles.contentsHead}><strong>Contents</strong> <button onClick={() => setTocHidden(!tocHidden)}>[{tocHidden ? "show" : "hide"}]</button></p>
        {!tocHidden && <ol className={styles.contentsList}>
          {byGroup.map(({ group: g, people: ps }, gi) => <li key={g}>
            <span className={styles.contentsGroup}><span className={styles.num}>{gi + 1}</span>{g}</span>
            <ol>{ps.map((p, pi) => <li key={p.name}><a href={`#${personSlug(p.name)}`} onClick={(e) => { e.preventDefault(); jump(p.name); }}><span className={styles.num}>{gi + 1}.{pi + 1}</span>{p.name}</a></li>)}</ol>
          </li>)}
        </ol>}
      </div>}

      {data.groups.filter((g) => people.some((p) => p.group === g)).map((g) => <section key={g} className={styles.group}>
        <h2 className={styles.groupTitle}>{g}</h2>
        {people.filter((p) => p.group === g).map((p) => <article key={p.name} className={styles.person} id={personSlug(p.name)}>
          <header className={styles.personHead}>
            <span className={styles.avatar} aria-hidden="true">{initials(p.name)}</span>
            <div><h3>{p.name}</h3>{p.role && <p>{p.role}</p>}</div>
          </header>
          <div className={styles.videos}>
            {p.videos.map((v) => <div key={v.id} className={styles.video}>
              <div className={styles.videoHead}>
                <span className={styles.thumb}><Image src={`https://img.youtube.com/vi/${v.id}/mqdefault.jpg`} alt="" width={96} height={54} /></span>
                <span className={styles.videoText}><strong>{v.title}</strong><span>{v.channel} · {monthYear(v.published)}</span></span>
              </div>
              <ul className={styles.clips}>
                {v.quotes.map((x) => <li key={x.id} className={styles.clip} data-stance={x.stance}>
                  <button className={styles.clipButton} onClick={() => setPlaying({ quote: x, video: v, person: p })} aria-label={`Play snippet: ${p.name}`}>
                    <span className={styles.play}><Play size={11} fill="currentColor" /></span>
                    <span className={styles.quote}>{x.prompt && <span className={styles.prompt}>[{x.prompt}] </span>}“{x.text}”</span>
                  </button>
                  <div className={styles.meta}>
                    <span className={styles.time}>{clock(x.end - x.start)}</span>
                    <details className={styles.transcript}>
                      <summary>Exact transcript</summary>
                      <p>{x.transcript}</p>
                    </details>
                  </div>
                </li>)}
              </ul>
            </div>)}
          </div>
        </article>)}
      </section>)}
      {!people.length && <p className={styles.empty}>No quotes match “{query}”.</p>}

    </div>

    {toc === "5" && <aside className={styles.railRight}>{railList}</aside>}
    </div>

    {toc === "4" && <>
      <button className={styles.indexButton} onClick={() => setIndexOpen(true)} aria-haspopup="dialog"><List size={15} /> Index <span>{people.length}</span></button>
      {indexOpen && <div className={styles.indexOverlay} onClick={() => setIndexOpen(false)}>
        <div className={styles.indexPanel} role="dialog" aria-label="Index of people" onClick={(e) => e.stopPropagation()}>
          <div className={styles.indexHead}>
            <Search size={14} aria-hidden="true" />
            <input autoFocus placeholder="Find a person" value={indexQuery} onChange={(e) => setIndexQuery(e.target.value)} aria-label="Find a person" />
            <button onClick={() => setIndexOpen(false)} aria-label="Close"><X size={16} /></button>
          </div>
          <div className={styles.indexBody}>
            {byGroup.map(({ group: g, people: ps }) => {
              const hits = ps.filter((p) => `${p.name} ${p.role}`.toLowerCase().includes(indexQuery.trim().toLowerCase()));
              return hits.length ? <div key={g}><p className={styles.railGroupName}>{g}</p>
                <ul>{hits.map((p) => <li key={p.name}><button onClick={() => jump(p.name)}><strong>{p.name}</strong><span>{p.role}</span></button></li>)}</ul></div> : null;
            })}
          </div>
        </div>
      </div>}
    </>}

    <nav className={styles.switcher} aria-label="Table of contents options">
      <span>Contents</span>
      {TOCS.map((d) => <button key={d.id} aria-pressed={toc === d.id} onClick={() => chooseToc(d.id)} title={d.name}>{d.id}<em>{d.name}</em></button>)}
    </nav>

    {playing && <div className={styles.overlay} role="dialog" aria-modal="true" aria-label={`Snippet: ${playing.person.name}`} onClick={() => setPlaying(null)}>
      <div className={styles.player} onClick={(e) => e.stopPropagation()}>
        <button className={styles.close} onClick={() => setPlaying(null)} aria-label="Close"><X size={18} /></button>
        <div className={styles.frame}>
          {playing.quote.snippetUrl
            ? <video key={playing.quote.id} src={playing.quote.snippetUrl} controls autoPlay playsInline />
            : <iframe key={playing.quote.id} src={`https://www.youtube-nocookie.com/embed/${playing.video.id}?start=${Math.floor(playing.quote.start)}&end=${Math.ceil(playing.quote.end)}&autoplay=1&rel=0&modestbranding=1`} title={playing.video.title} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />}
        </div>
        <div className={styles.playerText}>
          <p className={styles.playerQuote}>{playing.quote.prompt && <span className={styles.prompt}>[{playing.quote.prompt}] </span>}“{playing.quote.text}”</p>
          <p className={styles.playerWho}><strong>{playing.person.name}</strong>{playing.person.role && ` · ${playing.person.role}`}</p>
          <p className={styles.playerSource}>{playing.video.channel} · {monthYear(playing.video.published)} · <a href={`https://www.youtube.com/watch?v=${playing.video.id}&t=${Math.floor(playing.quote.start)}s`} target="_blank" rel="noopener noreferrer">Watch on YouTube <ExternalLink size={11} /></a></p>
          <details className={styles.transcript} open>
            <summary>Exact transcript</summary>
            <p>{playing.quote.transcript}</p>
          </details>
        </div>
      </div>
    </div>}
  </div>;
}
