import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Film,
  FolderOpen,
  Globe2,
  MapPin,
  Maximize2,
  Play,
  Radio,
  Trash2,
  TrendingDown,
  Users,
  Video,
  X,
} from "lucide-react";
import { ScrollReveal } from "../components/ScrollReveal";

interface OurWorkPageProps {
  onNavigate?: (tab: string) => void;
}

interface DocChapter {
  id: string;
  label: string;
  time: string;
  startSeconds: number;
  badgeColor: string;
  title: string;
  summary: string;
  detail: string;
  quote: string;
  image: string;
}

const DOC_CHAPTERS: DocChapter[] = [
  {
    id: "ch-1",
    label: "Chapter 01 · Intro",
    time: "00:00 – 01:10",
    startSeconds: 0,
    badgeColor: "text-sky-600 dark:text-sky-400",
    title: "The Coastal Lifeline & Artisanal Harbours",
    summary:
      "Aerial coastline views, Cape Coast shoreline, and Jamestown's traditional painted fishing canoes.",
    detail:
      "Opening across Ghana’s Atlantic shoreline—from historic coastal forts to Jamestown Fishing Harbour—the documentary introduces the vital bond between artisanal canoes, coastal ecosystems, and family food security.",
    quote:
      "“Connecting Technology, Communities and Marine Conservation — UN SDG 14: Life Below Water.”",
    image: "/images/our-work/hero-coast.jpg",
  },
  {
    id: "ch-2",
    label: "Chapter 02 · Interviews",
    time: "01:10 – 02:55",
    startSeconds: 70,
    badgeColor: "text-amber-600 dark:text-amber-400",
    title: "Community Voices: Ramson & Fisher Families",
    summary:
      "How rainwater washes refuse into the sea, turning water dark, foul-smelling, and killing juvenile fish.",
    detail:
      "Filmed in Accra in December 2026, Ramson and a second community speaker—who grew up watching his father fish—describe how plastic and chemical runoff discolors the sea, spoils catch taste and smell, and shrinks yields.",
    quote:
      "“Before, you could go out and catch plenty of fish quickly. Now the chemicals kill the young ones and you return with almost nothing.”",
    image: "/images/our-work/finding-fish-decline.jpg",
  },
  {
    id: "ch-3",
    label: "Chapter 03 · Pressure",
    time: "02:55 – 04:20",
    startSeconds: 175,
    badgeColor: "text-rose-600 dark:text-rose-400",
    title: "Port Activity, Runoff & Shrinking Catches",
    summary:
      "Industrial shipping pressures beside artisanal canoes—and why observations must become structured data.",
    detail:
      "Capturing industrial port operations alongside artisanal canoes, the film highlights why anecdotal community warnings—recorded as “Observations, Not Measurements”—need structured scientific monitoring.",
    quote:
      "“When the rain falls and waste enters the sea, the colour of the water changes and fish quality suffers.”",
    image: "/images/our-work/doc-harbour-port.jpg",
  },
  {
    id: "ch-4",
    label: "Chapter 04 · The Platform",
    time: "04:20 – 05:57",
    startSeconds: 260,
    badgeColor: "text-teal-600 dark:text-teal-400",
    title: "OceanSense Ghana: Monitoring & Incident Action",
    summary:
      "Dashboard telemetry (pH, Temp, Salinity, DO), station maps, and verified incident reporting.",
    detail:
      "Showcasing the four pillars of OceanSense Ghana: Field Records Dashboard, Coastal Monitoring Maps, Public Incident Reporting (OSG-YYYY-XXXXXX), and Water Quality Analysis.",
    quote:
      "“The ocean sustains lives. Understanding its challenges is the first step towards protecting it.”",
    image: "/images/our-work/scenic-conservation.jpg",
  },
];

const DISCUSSION_PHOTOS = [
  {
    image: "/images/our-work/disc-laptop-trio.jpg",
    tag: "System Architecture",
    title: "Hands-On Code & Telemetry Review",
    desc: "Group 14 members reviewing FastAPI endpoints, coastal station schemas, and incident reference workflows.",
  },
  {
    image: "/images/our-work/disc-classroom-group.jpg",
    tag: "Research Alignment",
    title: "Cross-Team Findings Synthesis",
    desc: "Classroom brainstorming session connecting coastal fisher interviews with marine water-quality indicators.",
  },
  {
    image: "/images/our-work/disc-planning-duo.jpg",
    tag: "UI & UX Iteration",
    title: "Dashboard & Theme Calibration",
    desc: "Iterating on light/dark theme contrast, coastal station cards, and mobile responsiveness.",
  },
  {
    image: "/images/our-work/disc-members-smile.jpg",
    tag: "Community Focus",
    title: "Outreach & Documentary Planning",
    desc: "Preparing field interview questions and community field-note categories for coastal engagements.",
  },
  {
    image: "/images/our-work/disc-team-portrait.jpg",
    tag: "INFT 2510 · Group 14",
    title: "The OceanSense Ghana Team",
    desc: "Full Group 14 team portrait after evening project review for UN SDG 14: Life Below Water.",
  },
];

interface FindingItem {
  id: string;
  number: string;
  badge: string;
  category: "water" | "livelihood";
  eyebrow: string;
  title: string;
  description: string;
  impactLabel: string;
  impactText: string;
  solutionText: string;
  image: string;
  imageAlt: string;
  imageRight?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

const FINDINGS: FindingItem[] = [
  {
    id: "finding-1",
    number: "01",
    badge: "Finding 01 · Information Gap",
    category: "livelihood",
    eyebrow: "Lack of Real-Time Coastal Visibility",
    title: "Inadequate Information",
    description:
      "Local fishermen and coastal farmers head to sea relying solely on visual intuition rather than timely scientific warnings. Without accessible advisories on turbidity, dissolved oxygen, or chemical plumes, crews waste fuel and hours navigating degraded zones—and community sightings remain isolated “observations, not measurements.”",
    impactLabel: "Impact on Farmers & Fishers",
    impactText: "Uninformed voyages, wasted fuel, and unrecorded pollution events.",
    solutionText:
      "Live station dashboards, coastal maps, and public incident tracking (OSG-YYYY-XXXXXX).",
    image: "/images/our-work/doc-harbour-port.jpg",
    imageAlt: "Busy Ghanaian fishing harbour where fishers lack live water quality data",
    imageRight: false,
    icon: Radio,
  },
  {
    id: "finding-2",
    number: "02",
    badge: "Finding 02 · Catch Decline",
    category: "livelihood",
    eyebrow: "Erosion of Artisanal Livelihoods",
    title: "Decrease in Fishes per Fishing Time",
    description:
      "In our Accra interviews, fishers who grew up watching their fathers haul abundant catches within minutes now spend entire mornings and evenings at sea for a fraction of the yield. Toxic runoff kills juvenile fish near shore, forcing canoes farther out while household earnings shrink.",
    impactLabel: "Field Testimony",
    impactText: "“Chemicals kill the young fish—hours at sea now bring back very little.”",
    solutionText:
      "Tracks Dissolved Oxygen (DO) and nursery-zone health trends over time.",
    image: "/images/our-work/finding-fish-decline.jpg",
    imageAlt: "Ghanaian artisanal fishermen hauling sparse nets at dusk",
    imageRight: true,
    icon: TrendingDown,
  },
  {
    id: "finding-3",
    number: "03",
    badge: "Finding 03 · Marine Pollution",
    category: "water",
    eyebrow: "Plastic, Stormwater & Industrial Waste",
    title: "Pollution",
    description:
      "When heavy rains fall, improperly disposed plastics, household refuse, and urban drainage sweep straight down gutters and lagoons into the ocean. Nets snag on submerged debris, boats suffer fouling, and marine habitats along Jamestown, Labadi, and Tema face relentless contamination.",
    impactLabel: "Primary Drivers",
    impactText: "Rainwater runoff, single-use plastics, and coastal dumping.",
    solutionText:
      "Geotagged community incident reports and beach cleanup coordination.",
    image: "/images/our-work/finding-pollution.jpg",
    imageAlt: "Plastic waste and coastal pollution washing near wooden fishing canoes",
    imageRight: false,
    icon: Trash2,
  },
  {
    id: "finding-4",
    number: "04",
    badge: "Finding 04 · Water Quality Loss",
    category: "water",
    eyebrow: "Sensory & Chemical Degradation",
    title: "Coloration, Distasteful & Odoured Water Destroying Fish Life and Quality",
    description:
      "Community members described unmistakable shifts in sea color—turning dark, murky brown or greenish after runoff—paired with foul odours and an unnatural taste in fish caught nearby. This chemical and organic load suffocates marine life and lowers the market value and safety of local harvests.",
    impactLabel: "Observed Symptoms",
    impactText: "Abnormal water coloration, pungent odour, and spoiled fish quality.",
    solutionText:
      "Tracks pH, Salinity (PSU), Temperature (°C), and water-clarity alerts.",
    image: "/images/our-work/finding-discolored-water.jpg",
    imageAlt: "Turbid brownish-green discolored ocean water washing ashore",
    imageRight: true,
    icon: Droplets,
  },
  {
    id: "finding-5",
    number: "05",
    badge: "Finding 05 · Ecosystem Threat",
    category: "water",
    eyebrow: "Long-Term Marine Habitat Loss",
    title: "The Destruction of Ocean Water Bodies",
    description:
      "Taken together, unchecked waste, chemical discharge, coastal erosion, and habitat stress are steadily destroying the lagoons, estuaries, and nearshore ocean water bodies that sustain Ghana’s biodiversity. Protecting these waters is urgent—not just for fish stocks, but for every coastal family’s future.",
    impactLabel: "Ecosystem Risk",
    impactText: "Degraded spawning lagoons, reef stress, and marine biodiversity loss.",
    solutionText:
      "Advancing UN SDG 14 through transparent community and researcher action.",
    image: "/images/our-work/scenic-conservation.jpg",
    imageAlt: "Healthy coral reef and schooling fish representing ocean ecosystems to protect",
    imageRight: false,
    icon: Globe2,
  },
];

export const OurWorkPage: React.FC<OurWorkPageProps> = ({ onNavigate }) => {
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [videoSrc, setVideoSrc] = useState<string>("/videos/OceanSense_Documentary.mp4");
  const [videoSourceLabel, setVideoSourceLabel] = useState<string>("/videos/OceanSense_Documentary.mp4");
  const [videoMissing, setVideoMissing] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [findingFilter, setFindingFilter] = useState<"all" | "water" | "livelihood">("all");
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const localObjectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (localObjectUrlRef.current) {
        URL.revokeObjectURL(localObjectUrlRef.current);
      }
    };
  }, []);

  const handleLocalVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localObjectUrlRef.current) {
      URL.revokeObjectURL(localObjectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    localObjectUrlRef.current = url;
    setVideoSrc(url);
    setVideoSourceLabel(file.name);
    setVideoMissing(false);
    setVideoReady(true);
    requestAnimationFrame(() => {
      const v = videoRef.current;
      if (v) {
        v.load();
        v.play().catch(() => {});
      }
    });
  };

  const handleSeekChapter = (seconds: number, idx: number) => {
    setActiveChapterIdx(idx);
    const v = videoRef.current;
    if (v && !videoMissing) {
      v.scrollIntoView({ behavior: "smooth", block: "center" });
      try {
        v.currentTime = seconds;
        v.play().catch(() => {});
      } catch {
        // ignore seek before metadata load
      }
    }
  };

  const activeChapter = DOC_CHAPTERS[activeChapterIdx];
  const filteredFindings = FINDINGS.filter(
    (f) => findingFilter === "all" || f.category === findingFilter
  );

  const stepLightbox = (dir: number) => {
    if (lightboxIdx === null) return;
    setLightboxIdx((lightboxIdx + dir + DISCUSSION_PHOTOS.length) % DISCUSSION_PHOTOS.length);
  };

  return (
    <div className="space-y-12 pb-16">
      {/* ========================================================= */}
      {/* SCENIC HERO SECTION                                       */}
      {/* ========================================================= */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 shadow-xl">
        <img
          src="/images/our-work/hero-coast.jpg"
          alt="Scenic Ghanaian Atlantic coastline with traditional painted wooden fishing canoes at golden hour"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-slate-950/30" />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/45 to-transparent" />

        <div className="relative z-10 px-6 py-12 sm:px-10 sm:py-16 lg:px-14 lg:py-20">
          <div className="max-w-3xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/20 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-cyan-200 backdrop-blur-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
              INFT 2510 · Group 14 · UN SDG 14: Life Below Water
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.08]">
              Our Work: Voices, Evidence &amp; Action Along Ghana’s Coast
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
              From classroom strategy sessions to harbour interviews in Accra, we documented the daily realities facing Ghanaian fishers and coastal farmers—and built OceanSense Ghana to turn lived observations into measurable marine protection.
            </p>

            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href="#our-work-documentary"
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:bg-cyan-400"
              >
                <Film className="h-4 w-4" />
                The OceanSense Documentary
              </a>
              <a
                href="#our-work-discussions"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
              >
                <Users className="h-4 w-4" />
                Our Discussions
              </a>
              <a
                href="#our-work-findings"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
              >
                <AlertTriangle className="h-4 w-4 text-amber-300" />
                Our 5 Key Findings
              </a>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-3 border-t border-white/15 pt-6 lg:grid-cols-4">
            <div className="rounded-2xl border border-white/15 bg-slate-950/60 p-4 backdrop-blur-md">
              <div className="text-2xl font-extrabold text-white sm:text-3xl">05:57</div>
              <div className="mt-0.5 text-xs font-medium text-cyan-300">Field Documentary Runtime</div>
            </div>
            <div className="rounded-2xl border border-white/15 bg-slate-950/60 p-4 backdrop-blur-md">
              <div className="text-2xl font-extrabold text-amber-300 sm:text-3xl">5 Issues</div>
              <div className="mt-0.5 text-xs font-medium text-slate-300">Documented Fisher Challenges</div>
            </div>
            <div className="rounded-2xl border border-white/15 bg-slate-950/60 p-4 backdrop-blur-md">
              <div className="text-2xl font-extrabold text-emerald-300 sm:text-3xl">5 Stations</div>
              <div className="mt-0.5 text-xs font-medium text-slate-300">Accra, Central &amp; Western Coast</div>
            </div>
            <div className="rounded-2xl border border-white/15 bg-slate-950/60 p-4 backdrop-blur-md">
              <div className="text-2xl font-extrabold text-white sm:text-3xl">Group 14</div>
              <div className="mt-0.5 text-xs font-medium text-slate-300">UENR Research &amp; Engineering</div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================= */}
      {/* SECTION 1: THE OCEANSENSE DOCUMENTARY                     */}
      {/* ========================================================= */}
      <ScrollReveal>
        <section
          id="our-work-documentary"
          className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 space-y-8"
        >
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-amber-600">
                <span className="h-0.5 w-8 bg-amber-500" />
                01 · Documentary Spotlight
              </div>
              <h2 className="text-2xl font-extrabold text-navy-900 sm:text-4xl">
                The OceanSense Documentary
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
                Filmed along Ghana’s coastline in December 2026, our documentary captures firsthand accounts from Accra’s fishing communities—revealing why coastal waters are changing and how technology helps protect marine livelihoods.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
                <MapPin className="h-3.5 w-3.5 text-ocean-700" />
                Jamestown · Tema · Cape Coast
              </span>
              <button
                type="button"
                onClick={() => handleSeekChapter(0, 0)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ocean-700 px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-ocean-600"
              >
                <Play className="h-3.5 w-3.5" />
                Play Full Documentary
              </button>
            </div>
          </div>

          {/* Embedded In-Site Documentary Video Compartment */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
                <span className="text-xs font-bold text-white sm:text-sm">
                  Watch the Full Documentary On-Site
                </span>
                <code className="hidden rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-cyan-300 sm:inline-block">
                  {videoSourceLabel}
                </code>
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="local-doc-video-picker"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-cyan-400"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Select Video from Folder
                </label>
                <input
                  id="local-doc-video-picker"
                  type="file"
                  accept="video/mp4,video/webm,video/*"
                  className="hidden"
                  onChange={handleLocalVideoSelect}
                />
              </div>
            </div>

            <div className="relative flex aspect-video items-center justify-center bg-black">
              <video
                ref={videoRef}
                src={videoSrc}
                controls
                playsInline
                preload="metadata"
                poster="/images/our-work/doc-harbour-port.jpg"
                onError={() => {
                  setVideoMissing(true);
                  setVideoReady(false);
                }}
                onLoadedData={() => {
                  setVideoMissing(false);
                  setVideoReady(true);
                }}
                className="h-full w-full bg-black object-contain"
              />

              {videoMissing && !videoReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/88 p-6 text-center backdrop-blur-sm">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/30 bg-cyan-500/20 text-cyan-300">
                    <Film className="h-7 w-7" />
                  </div>
                  <h3 className="mb-2 text-lg font-bold text-white sm:text-xl">
                    Documentary Video Compartment Ready
                  </h3>
                  <p className="mb-5 max-w-lg text-xs leading-relaxed text-slate-300 sm:text-sm">
                    Place{" "}
                    <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-amber-300">
                      OceanSense_Documentary.mp4
                    </code>{" "}
                    inside{" "}
                    <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-cyan-300">
                      frontend/public/videos/
                    </code>{" "}
                    so it loads automatically, or choose the video file from your computer right now to play it directly here.
                  </p>
                  <label
                    htmlFor="local-doc-video-picker"
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:bg-cyan-400 sm:text-sm"
                  >
                    <FolderOpen className="h-4 w-4" />
                    Choose OceanSense_Documentary.mp4 from Folder
                  </label>
                </div>
              )}
            </div>

            {/* Quick Chapter Seek Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/90 px-4 py-3 text-xs sm:px-5">
              <span className="font-medium text-slate-400">Jump to Chapter in Video:</span>
              <div className="flex flex-wrap gap-2">
                {DOC_CHAPTERS.map((ch, idx) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleSeekChapter(ch.startSeconds, idx)}
                    className={`rounded-lg border px-2.5 py-1 transition-colors ${
                      activeChapterIdx === idx
                        ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200 font-semibold"
                        : "border-slate-700 bg-slate-800 text-slate-200 hover:border-cyan-500/40 hover:text-cyan-300"
                    }`}
                  >
                    {ch.time.split(" – ")[0]} · {ch.title.split(":")[0]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Chapter Storyboard */}
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-stretch">
            {/* Featured Documentary Frame */}
            <div className="lg:col-span-7">
              <div className="group relative aspect-[16/10] overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-xl">
                <img
                  src={activeChapter.image}
                  alt={activeChapter.title}
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-transparent" />

                <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
                  <span className="rounded-full border border-white/20 bg-slate-950/80 px-3 py-1 text-xs font-semibold text-cyan-300 backdrop-blur-md">
                    {activeChapter.label} · {activeChapter.time}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSeekChapter(activeChapter.startSeconds, activeChapterIdx)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 shadow transition hover:bg-amber-300"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Play Chapter ({activeChapter.time.split(" – ")[0]})
                  </button>
                </div>

                <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8">
                  <h3 className="text-xl font-bold text-white sm:text-2xl">
                    {activeChapter.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-200 sm:text-sm">
                    {activeChapter.detail}
                  </p>
                  <div className="mt-4 rounded-xl border border-white/15 bg-white/10 p-3.5 text-xs italic text-amber-100 backdrop-blur-md sm:text-sm">
                    {activeChapter.quote}
                  </div>
                </div>
              </div>
            </div>

            {/* Chapter Selector */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Select a Documentary Chapter to Inspect &amp; Seek
              </div>
              {DOC_CHAPTERS.map((ch, idx) => {
                const isActive = idx === activeChapterIdx;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleSeekChapter(ch.startSeconds, idx)}
                    className={`rounded-2xl p-4 text-left transition-all ${
                      isActive
                        ? "border-2 border-cyan-500 bg-cyan-50/70 shadow-sm"
                        : "border border-slate-200 bg-slate-50 hover:border-cyan-400/60"
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className={`text-xs font-bold uppercase tracking-wider ${ch.badgeColor}`}>
                        {ch.label}
                      </span>
                      <span className="font-mono text-xs text-slate-500">{ch.time}</span>
                    </div>
                    <div className="text-sm font-bold text-navy-900 sm:text-base">{ch.title}</div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">{ch.summary}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* ========================================================= */}
      {/* SECTION 2: OUR DISCUSSIONS (ACTUAL TEAM PHOTOS)           */}
      {/* ========================================================= */}
      <ScrollReveal delay={60}>
        <section id="our-work-discussions" className="space-y-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-ocean-700">
                <span className="h-0.5 w-8 bg-ocean-700" />
                02 · Team &amp; Planning Sessions
              </div>
              <h2 className="text-2xl font-extrabold text-navy-900 sm:text-4xl">
                Our Discussions &amp; Collaborative Build
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
                Every feature in OceanSense Ghana was shaped through intensive Group 14 discussions—debating coastal field evidence, refining UI accessibility, and aligning software architecture with SDG 14. Click any photo to enlarge.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <Maximize2 className="h-4 w-4 text-ocean-700" />
              5 Field &amp; Classroom Photographs
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
            {/* Large Vertical Left */}
            <button
              type="button"
              onClick={() => setLightboxIdx(0)}
              className="group relative aspect-[3/4] overflow-hidden rounded-3xl border border-slate-200 bg-slate-900 text-left shadow-lg md:col-span-5"
            >
              <img
                src={DISCUSSION_PHOTOS[0].image}
                alt={DISCUSSION_PHOTOS[0].title}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6">
                <span className="mb-2 inline-block rounded-lg border border-cyan-400/30 bg-cyan-500/25 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
                  {DISCUSSION_PHOTOS[0].tag}
                </span>
                <h3 className="text-lg font-bold text-white">{DISCUSSION_PHOTOS[0].title}</h3>
                <p className="mt-1 text-xs text-slate-200/90">{DISCUSSION_PHOTOS[0].desc}</p>
              </div>
            </button>

            {/* Right 2x2 Grid */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 md:col-span-7">
              {DISCUSSION_PHOTOS.slice(1).map((item, idx) => (
                <button
                  key={item.image}
                  type="button"
                  onClick={() => setLightboxIdx(idx + 1)}
                  className="group relative aspect-[4/3] overflow-hidden rounded-3xl border border-slate-200 bg-slate-900 text-left shadow-lg"
                >
                  <img
                    src={item.image}
                    alt={item.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-5">
                    <span className="mb-1.5 inline-block rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 backdrop-blur-sm">
                      {item.tag}
                    </span>
                    <h3 className="text-base font-bold text-white">{item.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-200/85 line-clamp-2">{item.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* ========================================================= */}
      {/* SECTION 3: OUR FINDINGS (5 KEY ISSUES)                    */}
      {/* ========================================================= */}
      <ScrollReveal delay={80}>
        <section
          id="our-work-findings"
          className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 space-y-8"
        >
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-rose-600">
                <span className="h-0.5 w-8 bg-rose-500" />
                03 · Field Research &amp; Lived Reality
              </div>
              <h2 className="text-2xl font-extrabold text-navy-900 sm:text-4xl">
                Our Findings: Five Critical Challenges Facing Fishermen &amp; Coastal Farmers
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
                Our field investigations revealed how environmental neglect and missing information compound daily hardship for coastal workers. Below are the five core issues documented directly from our community engagements.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              {[
                { id: "all" as const, label: "All 5 Issues" },
                { id: "water" as const, label: "Water & Pollution" },
                { id: "livelihood" as const, label: "Catch & Information" },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFindingFilter(pill.id)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                    findingFilter === pill.id
                      ? "bg-ocean-700 text-white shadow-sm"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-8">
            {filteredFindings.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.id}
                  className="grid grid-cols-1 overflow-hidden rounded-3xl border border-slate-200 bg-slate-50 shadow-md lg:grid-cols-12"
                >
                  <div
                    className={`relative min-h-[260px] lg:col-span-5 ${
                      item.imageRight ? "lg:order-2" : ""
                    }`}
                  >
                    <img
                      src={item.image}
                      alt={item.imageAlt}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute top-4 left-4 rounded-full border border-white/15 bg-slate-950/85 px-3 py-1 text-xs font-bold text-cyan-300 backdrop-blur-md">
                      {item.badge}
                    </div>
                  </div>

                  <div
                    className={`flex flex-col justify-center p-6 sm:p-8 lg:col-span-7 ${
                      item.imageRight ? "lg:order-1" : ""
                    }`}
                  >
                    <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ocean-700">
                      <Icon className="h-4 w-4" />
                      <span>{item.eyebrow}</span>
                    </div>
                    <h3 className="text-2xl font-extrabold text-navy-900 sm:text-3xl">
                      {item.title}
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                      {item.description}
                    </p>

                    <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2">
                      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                        <div className="text-[11px] font-bold uppercase text-rose-600">
                          {item.impactLabel}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-600">{item.impactText}</div>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                        <div className="text-[11px] font-bold uppercase text-teal-700">
                          OceanSense Solution
                        </div>
                        <div className="mt-0.5 text-xs text-slate-600">{item.solutionText}</div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </ScrollReveal>

      {/* ========================================================= */}
      {/* SCENIC CLOSING CALLOUT                                    */}
      {/* ========================================================= */}
      <ScrollReveal delay={100}>
        <section className="relative overflow-hidden rounded-3xl border border-slate-200 py-16 px-6 text-center shadow-xl sm:py-24">
          <img
            src="/images/our-work/scenic-conservation.jpg"
            alt="Crystal clear underwater coral and schooling fish"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-[2px]" />
          <div className="relative z-10 mx-auto max-w-3xl">
            <span className="mb-4 inline-block rounded-full border border-emerald-400/35 bg-emerald-500/20 px-3 py-1 text-xs font-bold uppercase tracking-widest text-emerald-200">
              Our Motto
            </span>
            <h2 className="text-3xl font-extrabold leading-tight text-white sm:text-5xl">
              “All life matters, even the ones in the deep of the waters.”
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-sm text-slate-200 sm:text-base">
              Explore live coastal station telemetry, inspect community incident reports, or review platform monitoring across Ghana’s coast.
            </p>
            {onNavigate && (
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate("locations")}
                  className="rounded-xl bg-cyan-500 px-6 py-2.5 text-sm font-bold text-slate-950 shadow-lg transition hover:bg-cyan-400"
                >
                  Explore Coastal Map
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("report")}
                  className="rounded-xl border border-white/25 bg-white/10 px-6 py-2.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
                >
                  Report an Incident
                </button>
              </div>
            )}
          </div>
        </section>
      </ScrollReveal>

      {/* ========================================================= */}
      {/* LIGHTBOX MODAL FOR DISCUSSION PHOTOS                      */}
      {/* ========================================================= */}
      {lightboxIdx !== null && (
        <div
          className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
          onClick={() => setLightboxIdx(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxIdx(null)}
              className="absolute top-4 right-4 z-10 rounded-full bg-black/60 p-2 text-white hover:bg-black/80"
              aria-label="Close photo preview"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="flex max-h-[72vh] items-center justify-center bg-black">
              <img
                src={DISCUSSION_PHOTOS[lightboxIdx].image}
                alt={DISCUSSION_PHOTOS[lightboxIdx].title}
                className="max-h-[72vh] w-auto object-contain"
              />
            </div>
            <div className="flex items-center justify-between gap-4 bg-slate-900 p-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
                  {DISCUSSION_PHOTOS[lightboxIdx].tag}
                </span>
                <h3 className="mt-0.5 text-base font-bold text-white sm:text-lg">
                  {DISCUSSION_PHOTOS[lightboxIdx].title}
                </h3>
                <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                  {DISCUSSION_PHOTOS[lightboxIdx].desc}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => stepLightbox(-1)}
                  className="rounded-xl border border-slate-700 bg-slate-800 p-2.5 text-white hover:bg-slate-700"
                  aria-label="Previous photo"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepLightbox(1)}
                  className="rounded-xl border border-slate-700 bg-slate-800 p-2.5 text-white hover:bg-slate-700"
                  aria-label="Next photo"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
