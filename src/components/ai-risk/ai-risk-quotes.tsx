"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { ExternalLink, Play, X } from "lucide-react";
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

export function personSlug(name: string) {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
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

export function AiRiskQuotes({ data }: { data: AiRiskData }) {
  const [group, setGroup] = useState("All");
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [active, setActive] = useState("");
  const contentRef = useRef<HTMLDivElement>(null);

  const people = useMemo(() => data.people.filter((p) => group === "All" || p.group === group), [data.people, group]);
  const byGroup = useMemo(() => data.groups.map((g) => ({ group: g, people: people.filter((p) => p.group === g) })).filter((x) => x.people.length), [data.groups, people]);
  const count = (list: AiRiskPerson[]) => list.reduce((n, p) => n + p.videos.reduce((m, v) => m + v.quotes.length, 0), 0);

  function jump(name: string) {
    const el = document.getElementById(personSlug(name));
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", `#${personSlug(name)}`);
  }

  // Highlight the person whose section has reached the top of the screen.
  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = "";
      root.querySelectorAll<HTMLElement>("article[id]").forEach((el) => { if (el.getBoundingClientRect().top <= 190) current = el.id; });
      setActive(current || root.querySelector<HTMLElement>("article[id]")?.id || "");
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame); };
  }, [people]);
  useEffect(() => {
    document.querySelector<HTMLElement>(`[data-toc-id="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPlaying(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing]);

  return <div className={styles.root}>
    <div className={styles.layout}>
      <aside className={styles.railLeft}>
        <nav className={styles.rail} aria-label="People on this page">
          <p className={styles.railTitle}>Contents</p>
          {byGroup.map(({ group: g, people: ps }) => <div key={g}>
            <p className={styles.railGroupName}>{g}</p>
            <ul>{ps.map((p) => <li key={p.name}>
              <a href={`#${personSlug(p.name)}`} data-toc-id={personSlug(p.name)} aria-current={active === personSlug(p.name) ? "true" : undefined}
                onClick={(e) => { e.preventDefault(); jump(p.name); }}>{p.name}</a>
            </li>)}</ul>
          </div>)}
        </nav>
      </aside>

      <div className={styles.page} ref={contentRef}>
        <header className={styles.hero}>
          <p className={styles.kicker}>Snippy · Resources</p>
          <h1>What people say about AI extinction risk</h1>
          <p className={styles.lede}>{count(data.people)} snippets from {data.people.length} people, in their own words.</p>
        </header>

        <div className={styles.toolbar}>
          <div className={styles.chips} role="group" aria-label="Filter by group">
            {["All", ...data.groups].map((g) => <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
          </div>
          <select className={styles.jumpSelect} value="" onChange={(e) => e.target.value && jump(e.target.value)} aria-label="Jump to person">
            <option value="">Jump to person…</option>
            {byGroup.map(({ group: g, people: ps }) => <optgroup key={g} label={g}>{ps.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</optgroup>)}
          </select>
          <span className={styles.count}>{people.length} people · {count(people)} snippets</span>
        </div>

        {byGroup.map(({ group: g, people: ps }) => <section key={g} className={styles.group}>
          <h2 className={styles.groupTitle}>{g}</h2>
          {ps.map((p) => <article key={p.name} className={styles.person} id={personSlug(p.name)}>
            <header className={styles.personHead}>
              <div><h3>{p.name}</h3>{p.role && <p>{p.role}</p>}</div>
            </header>
            <div className={styles.videos}>
              {p.videos.map((v) => <div key={v.id} className={styles.video}>
                <div className={styles.videoHead}>
                  <span className={styles.thumb}><Image src={`https://img.youtube.com/vi/${v.id}/mqdefault.jpg`} alt="" width={96} height={54} /></span>
                  <span className={styles.videoText}><strong>{v.title}</strong><span>{v.channel} · {monthYear(v.published)}</span></span>
                </div>
                <ul className={styles.clips}>
                  {v.quotes.map((x) => <li key={x.id} className={styles.clip}>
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
      </div>
    </div>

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
