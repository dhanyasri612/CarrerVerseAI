import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipForward, Square } from "lucide-react";
import "./SpeechSectionPlayer.css";

const EMPTY_SEGMENTS = [];

export default function SpeechSectionPlayer({
  segments = EMPTY_SEGMENTS,
  language = "en",
  onSpeak = () => {},
  onPause = () => {},
  onResume = () => {},
  onStop = () => {},
  onSimpler = null,
  isSpeaking = false,
  isPaused = false,
  playRequest = 0,
  statusMessage = "",
}) {
  const [position, setPosition] = useState({ contentKey: "", index: 0 });
  const contentKey = segments.map(({ title, speechText }) => `${title}:${speechText}`).join("\n");
  const currentIndex = position.contentKey === contentKey ? position.index : 0;
  const currentSegment = segments[currentIndex];
  const onSpeakRef = useRef(onSpeak);
  const lastPlayRequestRef = useRef(0);

  useEffect(() => {
    onSpeakRef.current = onSpeak;
  }, [onSpeak]);

  useEffect(() => {
    if (playRequest !== lastPlayRequestRef.current) {
      lastPlayRequestRef.current = playRequest;
      const segment = segments[0];
      if (playRequest > 0 && segment) {
        onSpeakRef.current(segment.speechText, language, { speechReady: true });
      }
    }
  }, [playRequest, contentKey, language, segments]);

  if (!currentSegment) return null;

  const speakIndex = (index) => {
    const segment = segments[index];
    if (!segment) return;
    setPosition({ contentKey, index });
    onSpeak(segment.speechText, language, { speechReady: true });
  };

  const continueToNext = () => {
    if (currentIndex < segments.length - 1) speakIndex(currentIndex + 1);
  };

  const repeatExplanation = () => speakIndex(0);

  return (
    <section className="speech-section-player" aria-label="Cyra speech controls">
      <div className="speech-section-current" aria-live="polite">
        <strong>
          Speaking section {currentIndex + 1} of {segments.length}: {currentSegment.title}
        </strong>
        <p>{isSpeaking ? currentSegment.speechText : "Press Play to hear this section."}</p>
      </div>
      <div className="speech-section-controls">
        {isSpeaking ? (
          isPaused ? (
            <button type="button" onClick={onResume} aria-label="Resume speaking">
              <Play size={14} /> Resume
            </button>
          ) : (
            <button type="button" onClick={onPause} aria-label="Pause speaking">
              <Pause size={14} /> Pause
            </button>
          )
        ) : (
          <button type="button" onClick={() => speakIndex(currentIndex)} aria-label="Replay current section">
            <RotateCcw size={14} /> Replay section
          </button>
        )}
        {segments.length > 1 && (
          <>
            <button type="button" onClick={continueToNext} disabled={currentIndex >= segments.length - 1}>
              <SkipForward size={14} /> Continue to next section
            </button>
            <button type="button" onClick={repeatExplanation}>
              <RotateCcw size={14} /> Repeat explanation
            </button>
          </>
        )}
        {onSimpler && (
          <button type="button" onClick={onSimpler}>
            Explain more simply
          </button>
        )}
        <button type="button" onClick={onStop} aria-label="Stop speaking">
          <Square size={12} /> Stop
        </button>
      </div>
      {statusMessage && <p className="speech-section-status" role="status">{statusMessage}</p>}
    </section>
  );
}
