import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Captions,
  CheckCircle2,
  Code2,
  Maximize2,
  Minimize2,
  MousePointer2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import { trackEvent } from '../lib/analytics';

interface VideoDemoSectionProps {
  autoPlaySignal?: number;
  mp4Src?: string;
  webmSrc?: string;
  captionsVttSrc?: string;
  onStartFree: (sourceSection: string) => void;
}

interface CursorWaypoint {
  atSec: number;
  x: string;
  y: string;
  click?: boolean;
  focusTarget?: string;
}

interface DemoChapter {
  id: number;
  startSec: number;
  endSec: number;
  title: string;
  shortTitle: string;
  caption: string;
  waypoints: CursorWaypoint[];
}

const TOTAL_DURATION = 90;
const POSTER_IMAGE_PATH = '/src/assets/images/aeobeacon_video_poster_1795726791004.jpg';

const VIDEO_CHAPTERS: DemoChapter[] = [
  {
    id: 0,
    startSec: 0,
    endSec: 10,
    title: '01. The AI Visibility Problem',
    shortTitle: 'Problem',
    caption:
      'Buyers increasingly ask AI assistants for product shortlists. Traditional link rankings miss whether your brand is actually recommended.',
    waypoints: [
      { atSec: 0, x: '28%', y: '44%', focusTarget: 'trad' },
      { atSec: 2.2, x: '34%', y: '52%', click: true, focusTarget: 'trad' },
      { atSec: 5.0, x: '68%', y: '46%', click: true, focusTarget: 'ai' },
      { atSec: 7.8, x: '64%', y: '62%', focusTarget: 'ai' },
    ],
  },
  {
    id: 1,
    startSec: 10,
    endSec: 25,
    title: '02. Connect Your Website',
    shortTitle: 'Connect',
    caption:
      'Enter your domain to verify canonical structure, map public pages, and inspect AI crawler access in seconds.',
    waypoints: [
      { atSec: 10, x: '36%', y: '42%', click: true, focusTarget: 'url' },
      { atSec: 13.5, x: '72%', y: '42%', click: true, focusTarget: 'connect-btn' },
      { atSec: 17.5, x: '26%', y: '68%', focusTarget: 'urls' },
      { atSec: 20.5, x: '52%', y: '68%', click: true, focusTarget: 'schema' },
      { atSec: 23.0, x: '74%', y: '68%', focusTarget: 'status' },
    ],
  },
  {
    id: 2,
    startSec: 25,
    endSec: 40,
    title: '03. Track AI Visibility',
    shortTitle: 'Visibility',
    caption:
      'AEOBeacon evaluates buyer-intent prompts across ChatGPT, Perplexity, Claude, Gemini, and more to measure mentions and placement.',
    waypoints: [
      { atSec: 25, x: '24%', y: '46%', click: true, focusTarget: 'ChatGPT' },
      { atSec: 28.8, x: '46%', y: '46%', click: true, focusTarget: 'Perplexity' },
      { atSec: 32.5, x: '72%', y: '46%', click: true, focusTarget: 'Gemini' },
      { atSec: 36.2, x: '32%', y: '72%', click: true, focusTarget: 'AI Overviews' },
    ],
  },
  {
    id: 3,
    startSec: 40,
    endSec: 55,
    title: '04. Competitor & Citation Intelligence',
    shortTitle: 'Citations',
    caption:
      'Compare recommendation share against competitors and pinpoint third-party review hubs cited in AI responses.',
    waypoints: [
      { atSec: 40, x: '32%', y: '48%', focusTarget: 'comp' },
      { atSec: 43.2, x: '36%', y: '58%', click: true, focusTarget: 'comp' },
      { atSec: 47.5, x: '70%', y: '48%', click: true, focusTarget: 'cite-1' },
      { atSec: 51.5, x: '72%', y: '66%', click: true, focusTarget: 'cite-2' },
    ],
  },
  {
    id: 4,
    startSec: 55,
    endSec: 70,
    title: '05. Website Audit & Recommendations',
    shortTitle: 'Audit',
    caption:
      'Review technical and structured data findings, then move prioritized recommendations from Detected to Verified.',
    waypoints: [
      { atSec: 55, x: '38%', y: '46%', click: true, focusTarget: 'finding' },
      { atSec: 59.0, x: '24%', y: '68%', click: true, focusTarget: 'Detected' },
      { atSec: 62.5, x: '50%', y: '68%', click: true, focusTarget: 'Approved' },
      { atSec: 66.0, x: '76%', y: '68%', click: true, focusTarget: 'Verified' },
    ],
  },
  {
    id: 5,
    startSec: 70,
    endSec: 90,
    title: '06. Reports, Progress & Next Step',
    shortTitle: 'Reports',
    caption:
      'Monitor historical visibility baselines across platforms and export clear reports—ready to try with your own domain.',
    waypoints: [
      { atSec: 70, x: '46%', y: '38%', focusTarget: 'report' },
      { atSec: 75.5, x: '50%', y: '72%', focusTarget: 'cta' },
      { atSec: 80.0, x: '50%', y: '74%', click: true, focusTarget: 'cta' },
      { atSec: 85.5, x: '50%', y: '74%', click: true, focusTarget: 'cta' },
    ],
  },
];

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.min(TOTAL_DURATION, Math.floor(sec)));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export function VideoDemoSection({
  autoPlaySignal = 0,
  mp4Src,
  webmSrc,
  captionsVttSrc,
  onStartFree,
}: VideoDemoSectionProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const nativeVideoRef = useRef<HTMLVideoElement>(null);

  const [hasStarted, setHasStarted] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [loopPreview, setLoopPreview] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showIntegrationGuide, setShowIntegrationGuide] = useState(false);
  const [posterLoadError, setPosterLoadError] = useState(false);
  const [clickPulseCount, setClickPulseCount] = useState(0);
  const [userTapRipple, setUserTapRipple] = useState<{ id: number; x: number; y: number } | null>(
    null
  );
  const completedTrackedRef = useRef(false);
  const lastWaypointKeyRef = useRef<string>('');

  const hasNativeVideo = Boolean(mp4Src || webmSrc);

  useEffect(() => {
    if (autoPlaySignal > 0) {
      setHasStarted(true);
      setIsPlaying(true);
      completedTrackedRef.current = false;
      trackEvent('demo_video_play', { section: 'hero_trigger', label: 'walkthrough_play' });
      if (hasNativeVideo && nativeVideoRef.current) {
        nativeVideoRef.current.play().catch(() => {});
      }
    }
  }, [autoPlaySignal, hasNativeVideo]);

  useEffect(() => {
    if (hasNativeVideo || !isPlaying) return;
    const tickMs = 200;
    const timer = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + (tickMs / 1000) * playbackRate;
        if (next >= TOTAL_DURATION) {
          if (!completedTrackedRef.current) {
            completedTrackedRef.current = true;
            trackEvent('demo_video_complete', {
              section: 'video_demo',
              label: 'walkthrough_90s_complete',
            });
          }
          if (loopPreview) {
            return 0;
          }
          setIsPlaying(false);
          return TOTAL_DURATION;
        }
        return next;
      });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, hasNativeVideo, loopPreview, playbackRate]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const currentChapter =
    VIDEO_CHAPTERS.find((c) => currentTime >= c.startSec && currentTime < c.endSec) ??
    VIDEO_CHAPTERS[VIDEO_CHAPTERS.length - 1];

  const activeWaypoint =
    [...currentChapter.waypoints].reverse().find((wp) => currentTime >= wp.atSec) ??
    currentChapter.waypoints[0];

  useEffect(() => {
    if (!hasStarted) return;
    const key = `${currentChapter.id}-${activeWaypoint.atSec}`;
    if (key !== lastWaypointKeyRef.current) {
      lastWaypointKeyRef.current = key;
      if (activeWaypoint.click) {
        const timer = window.setTimeout(() => {
          setClickPulseCount((c) => c + 1);
        }, 420);
        return () => window.clearTimeout(timer);
      }
    }
  }, [hasStarted, currentChapter.id, activeWaypoint.atSec, activeWaypoint.click]);

  const handleStagePointerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setUserTapRipple({ id: Date.now(), x, y });
  };

  const handlePlayPause = () => {
    if (!hasStarted) {
      setHasStarted(true);
      setIsPlaying(true);
      trackEvent('demo_video_play', { section: 'video_demo', label: 'player_start' });
      if (hasNativeVideo && nativeVideoRef.current) {
        nativeVideoRef.current.play().catch(() => {});
      }
      return;
    }

    if (currentTime >= TOTAL_DURATION && !isPlaying) {
      setCurrentTime(0);
      setIsPlaying(true);
      completedTrackedRef.current = false;
      return;
    }

    const nextPlaying = !isPlaying;
    setIsPlaying(nextPlaying);
    if (nextPlaying) {
      trackEvent('demo_video_play', { section: 'video_demo', label: 'player_resume' });
    }
    if (hasNativeVideo && nativeVideoRef.current) {
      if (nextPlaying) {
        nativeVideoRef.current.play().catch(() => {});
      } else {
        nativeVideoRef.current.pause();
      }
    }
  };

  const handleSeek = (nextSec: number) => {
    const clamped = Math.max(0, Math.min(TOTAL_DURATION, nextSec));
    setHasStarted(true);
    setCurrentTime(clamped);
    if (hasNativeVideo && nativeVideoRef.current) {
      nativeVideoRef.current.currentTime = clamped;
    }
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen restricted inside sandboxed iframe
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === ' ' || e.key === 'k') {
      e.preventDefault();
      handlePlayPause();
    } else if (e.key.toLowerCase() === 'c') {
      setCaptionsOn((prev) => !prev);
    } else if (e.key.toLowerCase() === 'f') {
      toggleFullscreen();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleSeek(currentTime + 5);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleSeek(currentTime - 5);
    }
  };

  const progressPct = (currentTime / TOTAL_DURATION) * 100;

  return (
    <section
      id="demo-video"
      className="bg-slate-50 text-slate-900 py-16 sm:py-20 lg:py-28 border-b border-slate-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8 sm:mb-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-semibold text-blue-700">Product Demo Walkthrough</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
              See AEOBeacon in action.
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Discover how one platform helps you monitor AI visibility, understand competitors and
              identify opportunities to improve your brand&rsquo;s presence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                const nextLoop = !loopPreview;
                setLoopPreview(nextLoop);
                if (!hasStarted && nextLoop) {
                  setHasStarted(true);
                  setIsPlaying(true);
                  trackEvent('demo_video_play', {
                    section: 'video_demo',
                    label: 'looping_preview_toggle',
                  });
                }
              }}
              aria-pressed={loopPreview}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                loopPreview
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>{loopPreview ? 'Looping Preview: On' : 'Looping Preview'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowIntegrationGuide((prev) => !prev)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Asset &amp; MP4 Setup</span>
            </button>
          </div>
        </div>

        {/* Accessible Video Player Frame (Fluid height on mobile/tablet, 16:9 on large screens) */}
        <div
          ref={containerRef}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          aria-label="AEOBeacon product demonstration video player"
          className="rounded-2xl overflow-hidden bg-[#060B19] border border-slate-800 shadow-2xl focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {/* Responsive Stage */}
          <div
            className={`relative w-full bg-[#060B19] overflow-hidden select-none ${
              hasNativeVideo
                ? 'aspect-video'
                : !hasStarted
                ? 'min-h-[280px] sm:min-h-[380px] lg:aspect-video'
                : 'min-h-[340px] sm:min-h-[410px] lg:aspect-video'
            }`}
          >
            {hasNativeVideo ? (
              <video
                ref={nativeVideoRef}
                poster={POSTER_IMAGE_PATH}
                preload="metadata"
                autoPlay
                muted
                loop={loopPreview}
                playsInline
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onEnded={() => {
                  if (loopPreview && nativeVideoRef.current) {
                    nativeVideoRef.current.currentTime = 0;
                    nativeVideoRef.current.play().catch(() => {});
                  } else {
                    setIsPlaying(false);
                  }
                  if (!completedTrackedRef.current) {
                    completedTrackedRef.current = true;
                    trackEvent('demo_video_complete', {
                      section: 'video_demo',
                      label: 'native_video_complete',
                    });
                  }
                }}
                className="w-full h-full object-cover"
              >
                {webmSrc && <source src={webmSrc} type="video/webm" />}
                {mp4Src && <source src={mp4Src} type="video/mp4" />}
                {captionsVttSrc && (
                  <track
                    kind="captions"
                    src={captionsVttSrc}
                    srcLang="en"
                    label="English"
                    default={captionsOn}
                  />
                )}
              </video>
            ) : !hasStarted ? (
              /* Custom Poster Pre-Play State */
              <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] lg:min-h-0">
                {!posterLoadError ? (
                  <img
                    src={POSTER_IMAGE_PATH}
                    alt="AEOBeacon product demonstration preview poster"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onError={() => setPosterLoadError(true)}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-[#060B19] via-[#111A36] to-[#0B1224]" />
                )}

                <div className="relative z-10 min-h-[280px] sm:min-h-[380px] lg:h-full bg-gradient-to-t from-[#060B19]/90 via-[#060B19]/55 to-[#060B19]/35 flex flex-col items-center justify-center p-5 sm:p-8 text-center">
                  <button
                    type="button"
                    onClick={handlePlayPause}
                    aria-label="Play 90-second AEOBeacon product demonstration"
                    className="group inline-flex items-center justify-center w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-xl transition-transform duration-200 hover:scale-105 cursor-pointer"
                  >
                    <Play className="w-6 h-6 sm:w-8 sm:h-8 ml-0.5 sm:ml-1" />
                  </button>
                  <h3 className="mt-4 sm:mt-5 font-display text-lg sm:text-2xl font-bold text-white [text-wrap:balance]">
                    Watch the 90-Second Product Walkthrough
                  </h3>
                  <p className="mt-2 text-xs sm:text-sm text-slate-300 max-w-lg leading-relaxed">
                    Interactive 6-chapter walkthrough covering domain onboarding, AI visibility
                    tracking, competitor &amp; citation discovery, audits, and reporting.
                  </p>
                </div>
              </div>
            ) : (
              /* Responsive 6-Chapter Animated Walkthrough Canvas */
              <div className="relative w-full h-full min-h-[340px] sm:min-h-[410px] lg:min-h-0 p-3.5 sm:p-6 lg:p-8 flex flex-col justify-between bg-[radial-gradient(ellipse_at_top_right,rgba(37,99,235,0.22),#060B19_70%)]">
                {/* Top Walkthrough Chrome */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 pb-2.5 sm:pb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-display font-bold text-xs sm:text-sm text-white shrink-0">
                      AEOBeacon
                    </span>
                    <span className="text-slate-600 shrink-0">/</span>
                    <span className="text-xs font-medium text-teal-400 truncate">
                      {currentChapter.title}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                    <span className="hidden sm:inline">Animated Walkthrough Placeholder · </span>
                    01:30
                  </span>
                </div>

                {/* Chapter Scene Viewport */}
                <div
                  onClick={handleStagePointerClick}
                  className="relative flex-1 flex items-center justify-center py-4 sm:py-5"
                >
                  <AnimatePresence mode="wait">
                    {currentChapter.id === 0 && (
                      <motion.div
                        key="vid-ch-0"
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="w-full max-w-3xl grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4"
                      >
                        <div
                          className={`bg-[#0B1224] rounded-xl p-4 sm:p-5 space-y-1.5 sm:space-y-2 border transition-all duration-300 ${
                            activeWaypoint.focusTarget === 'trad'
                              ? 'border-blue-400/70 ring-1 ring-blue-400/30'
                              : 'border-slate-800'
                          }`}
                        >
                          <div className="text-xs text-slate-400">Traditional Search</div>
                          <div className="text-sm sm:text-base font-semibold text-white">
                            Rank #2 on organic links
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            Shows page links, but cannot report whether AI assistants recommend you.
                          </p>
                        </div>
                        <div
                          className={`bg-[#111A36] rounded-xl p-4 sm:p-5 space-y-1.5 sm:space-y-2 border transition-all duration-300 ${
                            activeWaypoint.focusTarget === 'ai'
                              ? 'border-teal-400/80 ring-1 ring-teal-400/30 shadow-lg shadow-teal-500/10'
                              : 'border-blue-500/40'
                          }`}
                        >
                          <div className="text-xs text-teal-400 font-semibold">
                            AI Answer Synthesis
                          </div>
                          <div className="text-sm sm:text-base font-semibold text-white">
                            2 competitors recommended · Brand omitted
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed">
                            AEOBeacon measures this exact visibility gap across engines.
                          </p>
                        </div>
                      </motion.div>
                    )}

                    {currentChapter.id === 1 && (
                      <motion.div
                        key="vid-ch-1"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="w-full max-w-xl bg-[#0B1224] border border-slate-800 rounded-xl p-4 sm:p-6 space-y-3.5 sm:space-y-4"
                      >
                        <div className="text-xs font-semibold text-teal-400">
                          Project Setup · Step 1
                        </div>
                        <div
                          className={`flex flex-wrap items-center justify-between gap-2 bg-[#060B19] rounded-lg px-3 sm:px-4 py-2.5 sm:py-3 border transition-all duration-300 ${
                            activeWaypoint.focusTarget === 'url'
                              ? 'border-blue-400 ring-1 ring-blue-400/40'
                              : 'border-blue-500/50'
                          }`}
                        >
                          <span className="font-mono text-xs sm:text-sm text-white truncate">
                            https://kestrelbilling.com
                          </span>
                          <span
                            className={`text-[11px] sm:text-xs font-semibold text-white px-2.5 py-1 rounded shrink-0 transition-transform duration-200 ${
                              activeWaypoint.focusTarget === 'connect-btn'
                                ? 'bg-teal-600 scale-95 ring-2 ring-teal-300/60'
                                : 'bg-blue-600'
                            }`}
                          >
                            Connected
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 text-xs">
                          <div
                            className={`bg-[#060B19] rounded-lg p-3 flex sm:block items-center justify-between border transition-colors ${
                              activeWaypoint.focusTarget === 'urls'
                                ? 'border-blue-400/70'
                                : 'border-slate-800'
                            }`}
                          >
                            <div className="text-slate-400">Pages Mapped</div>
                            <div className="font-mono text-sm sm:text-base font-semibold text-white sm:mt-0.5">
                              42 URLs
                            </div>
                          </div>
                          <div
                            className={`bg-[#060B19] rounded-lg p-3 flex sm:block items-center justify-between border transition-colors ${
                              activeWaypoint.focusTarget === 'schema'
                                ? 'border-amber-400/70'
                                : 'border-slate-800'
                            }`}
                          >
                            <div className="text-slate-400">Schema Check</div>
                            <div className="font-mono text-sm sm:text-base font-semibold text-amber-300 sm:mt-0.5">
                              2 Gaps
                            </div>
                          </div>
                          <div
                            className={`bg-[#060B19] rounded-lg p-3 flex sm:block items-center justify-between border transition-colors ${
                              activeWaypoint.focusTarget === 'status'
                                ? 'border-teal-400/70'
                                : 'border-slate-800'
                            }`}
                          >
                            <div className="text-slate-400">Project Status</div>
                            <div className="font-mono text-sm sm:text-base font-semibold text-teal-400 sm:mt-0.5">
                              Active
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {currentChapter.id === 2 && (
                      <motion.div
                        key="vid-ch-2"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="w-full max-w-2xl bg-[#0B1224] border border-slate-800 rounded-xl p-3.5 sm:p-5 space-y-3 sm:space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                          <span className="font-semibold text-white">
                            Multi-LLM Prompt Tracking (8 Engines)
                          </span>
                          <span className="text-teal-400 font-mono">200 daily prompts</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
                          {[
                            { name: 'ChatGPT', score: '44%', delta: '+9%' },
                            { name: 'Perplexity', score: '58%', delta: '+14%' },
                            { name: 'Claude', score: '37%', delta: '+6%' },
                            { name: 'Gemini', score: '49%', delta: '+11%' },
                            { name: 'AI Overviews', score: '52%', delta: '+12%' },
                            { name: 'Copilot', score: '41%', delta: '+8%' },
                            { name: 'Grok', score: '34%', delta: '+7%' },
                            { name: 'DeepSeek', score: '39%', delta: '+10%' },
                          ].map((engine) => {
                            const isFocused = activeWaypoint.focusTarget === engine.name;
                            return (
                              <div
                                key={engine.name}
                                className={`bg-[#060B19] rounded-lg p-2.5 sm:p-3 border transition-all duration-300 ${
                                  isFocused
                                    ? 'border-blue-400 ring-1 ring-blue-400/40 bg-[#0D1732]'
                                    : 'border-slate-800'
                                }`}
                              >
                                <div className="text-[11px] sm:text-xs text-slate-400 truncate">
                                  {engine.name}
                                </div>
                                <div className="flex items-baseline justify-between mt-1">
                                  <span className="font-mono text-base sm:text-lg font-semibold text-white tabular-nums">
                                    {engine.score}
                                  </span>
                                  <span className="font-mono text-[11px] sm:text-xs text-teal-400">
                                    {engine.delta}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}

                    {currentChapter.id === 3 && (
                      <motion.div
                        key="vid-ch-3"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4"
                      >
                        <div
                          className={`bg-[#0B1224] rounded-xl p-4 space-y-2.5 border transition-colors ${
                            activeWaypoint.focusTarget === 'comp'
                              ? 'border-blue-400/70'
                              : 'border-slate-800'
                          }`}
                        >
                          <div className="text-xs font-semibold text-white">
                            Competitor Recommendation Share
                          </div>
                          {[
                            { name: 'Ordway Systems', pct: 64, own: false },
                            { name: 'Kestrel Billing', pct: 47, own: true },
                            { name: 'RivetBooks', pct: 43, own: false },
                          ].map((row) => (
                            <div key={row.name} className="space-y-1">
                              <div className="flex justify-between text-xs gap-2">
                                <span
                                  className={
                                    row.own ? 'text-teal-300 font-semibold' : 'text-slate-300'
                                  }
                                >
                                  {row.name}
                                </span>
                                <span className="font-mono text-slate-300 tabular-nums">
                                  {row.pct}%
                                </span>
                              </div>
                              <div className="h-1.5 rounded bg-slate-800 overflow-hidden">
                                <div
                                  style={{ width: `${row.pct}%` }}
                                  className={`h-full ${row.own ? 'bg-teal-400' : 'bg-blue-500'}`}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="bg-[#0B1224] border border-slate-800 rounded-xl p-4 space-y-2">
                          <div className="text-xs font-semibold text-white">
                            Top Missing Citation Sources
                          </div>
                          <div
                            className={`text-xs bg-[#060B19] rounded p-2.5 text-slate-300 flex items-center justify-between gap-2 border transition-colors ${
                              activeWaypoint.focusTarget === 'cite-1'
                                ? 'border-amber-400/80 bg-[#121B35]'
                                : 'border-slate-800'
                            }`}
                          >
                            <span className="truncate">saasbenchmark.org</span>
                            <span className="text-amber-300 whitespace-nowrap shrink-0">
                              38 citations
                            </span>
                          </div>
                          <div
                            className={`text-xs bg-[#060B19] rounded p-2.5 text-slate-300 flex items-center justify-between gap-2 border transition-colors ${
                              activeWaypoint.focusTarget === 'cite-2'
                                ? 'border-amber-400/80 bg-[#121B35]'
                                : 'border-slate-800'
                            }`}
                          >
                            <span className="truncate">fintechreviewdaily.com</span>
                            <span className="text-amber-300 whitespace-nowrap shrink-0">
                              24 citations
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {currentChapter.id === 4 && (
                      <motion.div
                        key="vid-ch-4"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="w-full max-w-2xl bg-[#0B1224] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3.5 sm:space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-white">
                            Audit Finding → Verified Optimization
                          </span>
                          <span className="text-[11px] sm:text-xs text-teal-400 font-mono truncate">
                            /solutions/usage-based-billing
                          </span>
                        </div>
                        <div
                          className={`text-sm font-semibold text-white rounded-md px-2 py-1 -mx-2 transition-colors ${
                            activeWaypoint.focusTarget === 'finding' ? 'bg-blue-600/20' : ''
                          }`}
                        >
                          Add SoftwareApplication &amp; FAQPage JSON-LD schema
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          {['Detected', 'Reviewed', 'Approved', 'Completed', 'Verified'].map(
                            (stage, idx) => {
                              const focused = activeWaypoint.focusTarget === stage;
                              return (
                                <div
                                  key={stage}
                                  className={`rounded-lg py-2 px-2 text-center text-xs font-semibold border transition-all duration-300 ${
                                    focused
                                      ? 'bg-teal-500/25 border-teal-400 text-white scale-[1.03]'
                                      : 'bg-[#111A36] border-teal-500/40 text-teal-300'
                                  } ${idx === 4 ? 'col-span-2 sm:col-span-1' : ''}`}
                                >
                                  {stage}
                                </div>
                              );
                            }
                          )}
                        </div>
                      </motion.div>
                    )}

                    {currentChapter.id === 5 && (
                      <motion.div
                        key="vid-ch-5"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="w-full max-w-xl bg-[#0B1224] border border-slate-800 rounded-xl p-5 sm:p-6 text-center space-y-3.5 sm:space-y-4"
                      >
                        <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-400">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>Illustrative Baseline Progress &amp; Reporting</span>
                        </div>
                        <h4 className="font-display text-lg sm:text-xl font-bold text-white">
                          Track your own domain in minutes.
                        </h4>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Start Free with 5 weekly tracked prompts and a 15-page AEO audit, or
                          unlock all 8 LLMs on Growth.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            trackEvent('section_conversion', {
                              section: 'video_demo_end_cta',
                              label: 'Start Free',
                            });
                            onStartFree('video_demo');
                          }}
                          className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-lg transition-all cursor-pointer ${
                            activeWaypoint.focusTarget === 'cta'
                              ? 'bg-blue-500 ring-2 ring-blue-300/60 shadow-lg shadow-blue-500/30'
                              : 'bg-blue-600 hover:bg-blue-500'
                          }`}
                        >
                          <span>Start Free Now</span>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Human-Touch Animated Cursor + Click Ripples (visible across phone, tablet, and desktop) */}
                  <motion.div
                    aria-hidden="true"
                    animate={{
                      left: activeWaypoint.x,
                      top: activeWaypoint.y,
                    }}
                    transition={{ duration: 0.78, ease: [0.22, 1, 0.36, 1] }}
                    className="pointer-events-none absolute z-20 -translate-x-1 -translate-y-1 flex items-center"
                  >
                    {clickPulseCount > 0 && (
                      <motion.span
                        key={`ripple-${clickPulseCount}`}
                        initial={{ scale: 0.25, opacity: 0.9 }}
                        animate={{ scale: 2.3, opacity: 0 }}
                        transition={{ duration: 0.55, ease: 'easeOut' }}
                        className="absolute -left-2 -top-2 w-6 h-6 rounded-full border-2 border-teal-400 bg-teal-400/20"
                      />
                    )}
                    <motion.div
                      key={`press-${clickPulseCount}`}
                      initial={{ scale: 1 }}
                      animate={clickPulseCount > 0 ? { scale: [1, 0.78, 1] } : { scale: 1 }}
                      transition={{ duration: 0.28 }}
                      className="drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)]"
                    >
                      <MousePointer2 className="w-4 h-4 sm:w-5 sm:h-5 fill-blue-500 text-white" />
                    </motion.div>
                  </motion.div>

                  {/* Interactive User Click Ripple inside stage */}
                  {userTapRipple && (
                    <motion.span
                      key={userTapRipple.id}
                      aria-hidden="true"
                      style={{ left: userTapRipple.x - 16, top: userTapRipple.y - 16 }}
                      initial={{ scale: 0.2, opacity: 0.8 }}
                      animate={{ scale: 2.1, opacity: 0 }}
                      transition={{ duration: 0.5, ease: 'easeOut' }}
                      onAnimationComplete={() => setUserTapRipple(null)}
                      className="pointer-events-none absolute z-20 w-8 h-8 rounded-full border border-blue-400 bg-blue-400/20"
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Dedicated Non-Overlapping Captions Bar (never obscures video/card visuals) */}
          {captionsOn && hasStarted && (
            <div className="bg-[#040813] border-t border-slate-800/90 px-4 py-2.5 text-center">
              <p className="text-xs sm:text-sm text-slate-200 leading-snug max-w-3xl mx-auto">
                {currentChapter.caption}
              </p>
            </div>
          )}

          {/* Accessible Player Control Bar */}
          <div className="bg-[#0B1224] border-t border-slate-800 px-3.5 sm:px-4 py-3 space-y-3">
            {/* Scrubber & Chapter Markers */}
            <div className="space-y-1.5">
              <div className="relative flex items-center">
                <input
                  type="range"
                  min={0}
                  max={TOTAL_DURATION}
                  step={0.5}
                  value={currentTime}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Seek video timeline"
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
                <span className="shrink-0">
                  {formatSeconds(currentTime)} / {formatSeconds(TOTAL_DURATION)}
                </span>
                <span className="truncate px-1 text-slate-300 font-sans text-center">
                  {currentChapter.title}
                </span>
                <span className="shrink-0">{Math.round(progressPct)}%</span>
              </div>
            </div>

            {/* Action Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={handlePlayPause}
                  aria-label={isPlaying ? 'Pause video' : 'Play video'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors cursor-pointer shrink-0"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>
                    {isPlaying ? 'Pause' : currentTime >= TOTAL_DURATION ? 'Replay' : 'Play'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSeek(0)}
                  aria-label="Restart video"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>

                {/* Chapter quick-jump buttons */}
                <div className="hidden lg:flex items-center gap-1 pl-1">
                  {VIDEO_CHAPTERS.map((chap) => (
                    <button
                      key={chap.id}
                      type="button"
                      onClick={() => {
                        handleSeek(chap.startSec);
                        setIsPlaying(true);
                      }}
                      className={`px-2 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                        currentChapter.id === chap.id
                          ? 'bg-[#1A264B] text-teal-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {formatSeconds(chap.startSec)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPlaybackRate((prev) => (prev === 1 ? 1.5 : 1))}
                  aria-label="Toggle playback speed"
                  className="px-2.5 py-2 text-xs font-mono text-slate-300 hover:text-white bg-[#111A36] rounded-md transition-colors cursor-pointer"
                >
                  {playbackRate}x
                </button>

                <button
                  type="button"
                  onClick={() => setCaptionsOn((prev) => !prev)}
                  aria-pressed={captionsOn}
                  aria-label="Toggle captions"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    captionsOn
                      ? 'bg-[#1A264B] text-teal-300'
                      : 'bg-[#111A36] text-slate-400 hover:text-white'
                  }`}
                >
                  <Captions className="w-3.5 h-3.5" />
                  <span>CC</span>
                </button>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-[#111A36] text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Mobile/Tablet Chapter Strip */}
            <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pt-1 pb-0.5">
              {VIDEO_CHAPTERS.map((chap, idx) => (
                <button
                  key={chap.id}
                  type="button"
                  onClick={() => {
                    handleSeek(chap.startSec);
                    setIsPlaying(true);
                  }}
                  className={`px-2.5 py-1 text-[11px] rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    currentChapter.id === chap.id
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'bg-[#060B19] text-slate-400 border border-slate-800 hover:text-white'
                  }`}
                >
                  0{idx + 1}. {chap.shortTitle}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Transparent Placeholder Notice + MP4/WebM Replacement Instructions */}
        {showIntegrationGuide && (
          <div className="mt-6 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3 text-sm text-slate-700">
            <div className="font-display font-bold text-slate-950">
              Replacing the Animated Walkthrough Placeholder with Final Video Assets
            </div>
            <p className="text-slate-600 leading-relaxed break-words">
              This player currently renders an interactive 6-chapter animated walkthrough placeholder
              so visitors can inspect the full 90-second sequence without broken media. To switch
              to encoded video assets, pass your hosted file URLs to{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded break-all">
                &lt;VideoDemoSection mp4Src=&quot;/media/aeobeacon-demo.mp4&quot;
                webmSrc=&quot;/media/aeobeacon-demo.webm&quot;
                captionsVttSrc=&quot;/media/aeobeacon-demo.vtt&quot; /&gt;
              </code>
              . The component automatically renders a native HTML5{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">&lt;video&gt;</code>{' '}
              element with deferred loading (<code className="font-mono text-xs">preload=&quot;none&quot;</code>),
              poster thumbnail, WebM/MP4 fallback sources, and WebVTT closed captions.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
