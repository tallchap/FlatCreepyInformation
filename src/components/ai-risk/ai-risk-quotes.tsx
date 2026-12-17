"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { ExternalLink, Play, Search, X } from "lucide-react";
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

export const DESIGNS = [
  { id: "1", name: "Hairline" },
  { id: "2", name: "Editorial" },
  { id: "3", name: "Noir" },
  { id: "4", name: "Index" },
  { id: "5", name: "Snippy Soft" },
] as const;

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
  const [design, setDesign] = useState<string>("1");
  const [group, setGroup] = useState("All");
  const [query, setQuery] = useState("");
  const [playing, setPlaying] = useState<Playing | null>(null);

  useEffect(() => {
    const d = new URLSearchParams(window.location.search).get("design");
    if (d && DESIGNS.some((x) => x.id === d)) setDesign(d);
  }, []);
  function chooseDesign(id: string) {
    setDesign(id);
    const url = new URL(window.location.href);
    url.searchParams.set("design", id);
    window.history.replaceState(null, "", url);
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
  const count = (list: AiRiskPerson[]) => list.reduce((n, p) => n + p.videos.reduce((m, v) => m + v.quotes.length, 0), 0);

  return <div className={styles.root} data-design={design}>
    <div className={styles.page}>
      <header className={styles.hero}>
        <p className={styles.kicker}>Snippy · Collection</p>
        <h1>What people say about AI extinction risk</h1>
        <p className={styles.lede}>{count(data.people)} snippets from {data.people.length} people, in their own words. Each is a direct, first-person statement of the speaker&apos;s own concern about AI existential risk, cut from the {data.videosSearched.toLocaleString()} videos in the Snippy library that discuss it.</p>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.chips} role="group" aria-label="Filter by group">
          {["All", ...data.groups].map((g) => <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
        </div>
        <label className={styles.search}>
          <Search size={14} aria-hidden="true" />
          <input type="search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search names, quotes, shows" />
        </label>
        <span className={styles.count}>{people.length} people · {count(people)} snippets</span>
      </div>

      {data.groups.filter((g) => people.some((p) => p.group === g)).map((g) => <section key={g} className={styles.group}>
        <h2 className={styles.groupTitle}>{g}</h2>
        {people.filter((p) => p.group === g).map((p) => <article key={p.name} className={styles.person}>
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

      <footer className={styles.method}>
        <strong>How these were chosen.</strong> Every quote is a direct, first-person statement by the named speaker of their own
        belief or worry that AI could kill or permanently disempower humanity. Questions, anecdotes, descriptions of what others
        think, quotes of other people, and vague language were excluded, and independent reviewers checked each one against the
        surrounding transcript. Quotes are lightly edited for readability: filler words are removed, <em>[brackets]</em> only name
        a referent or the question being answered, and <em>[...]</em> marks a cut. Each snippet starts at the question when the quote
        answers one, and its exact transcript covers the whole snippet. Built {data.built}.
      </footer>
    </div>

    <nav className={styles.switcher} aria-label="Design options">
      <span>Design</span>
      {DESIGNS.map((d) => <button key={d.id} aria-pressed={design === d.id} onClick={() => chooseDesign(d.id)} title={d.name}>{d.id}<em>{d.name}</em></button>)}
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
          <p className={styles.playerSource}>{playing.video.title} · {playing.video.channel} · {monthYear(playing.video.published)} · <a href={`https://www.youtube.com/watch?v=${playing.video.id}&t=${Math.floor(playing.quote.start)}s`} target="_blank" rel="noopener noreferrer">Watch on YouTube <ExternalLink size={11} /></a></p>
          <details className={styles.transcript} open>
            <summary>Exact transcript</summary>
            <p>{playing.quote.transcript}</p>
          </details>
        </div>
      </div>
    </div>}
  </div>;
}
