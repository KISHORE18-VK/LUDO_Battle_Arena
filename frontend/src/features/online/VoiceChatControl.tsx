/* Voice chat control for online lobbies and battles.
 *
 * The button is the only place microphone permission is requested: browsers
 * prompt when the player explicitly clicks Join voice. Remote audio streams
 * are rendered into hidden <audio> sinks managed by the hook's remoteStreams.
 */

import { useEffect, useRef } from "react";
import type { VoiceChatController } from "./useVoiceChat";

export interface VoiceChatControlProps {
  voice: VoiceChatController;
  /** Display names keyed by player id (match participants). */
  participantNames?: Record<string, string>;
  /** Whether a second participant is present to talk to. */
  hasOtherPlayers?: boolean;
}

function MicIcon({ muted = false }: { muted?: boolean }) {
  return (
    <svg
      className="voice-control__icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
      <path d="M12 18v3" />
      <path d="M8.5 21h7" />
      {muted && <path d="M4 4l16 16" />}
    </svg>
  );
}

function RemoteAudio({ stream }: { stream: MediaStream }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const element = audioRef.current;
    if (!element) return undefined;
    element.srcObject = stream;
    return () => {
      element.srcObject = null;
    };
  }, [stream]);
  return <audio ref={audioRef} autoPlay playsInline />;
}

function VoiceAudioSinks({
  streams,
}: {
  streams: Record<string, MediaStream>;
}) {
  const entries = Object.entries(streams);
  if (entries.length === 0) return null;
  return (
    <div className="voice-audio-sinks" data-testid="voice-audio-sinks" aria-hidden="true">
      {entries.map(([playerId, stream]) => (
        <RemoteAudio key={playerId} stream={stream} />
      ))}
    </div>
  );
}

function peerSummary(
  voice: VoiceChatController,
  participantNames: Record<string, string>,
): string {
  if (voice.peers.length === 0) return "No one else is in voice yet.";
  return voice.peers
    .map((peer) => {
      const name = participantNames[peer.playerId] ?? "Player";
      const suffix = peer.muted
        ? "muted"
        : peer.state === "connected"
          ? "connected"
          : "connecting";
      return `${name} (${suffix})`;
    })
    .join(", ");
}

export default function VoiceChatControl({
  voice,
  participantNames = {},
  hasOtherPlayers = true,
}: VoiceChatControlProps) {
  const summary = peerSummary(voice, participantNames);
  const joinedLabel =
    voice.connectedPeerCount > 0
      ? `Voice · ${voice.connectedPeerCount}`
      : "Voice on";

  if (voice.status === "idle" || voice.status === "error") {
    const retry = voice.status === "error";
    return (
      <div
        className="voice-control"
        data-testid="voice-control"
        data-status={voice.status}
      >
        <button
          type="button"
          className="btn btn--ghost btn--sm voice-control__join"
          onClick={() => void voice.start()}
          disabled={!hasOtherPlayers}
          aria-label={
            retry
              ? "Retry voice chat (asks for microphone access)"
              : "Join voice chat (asks for microphone access)"
          }
          title={
            hasOtherPlayers
              ? "Join voice chat — your browser will ask for microphone access"
              : "Voice chat becomes available when another player joins"
          }
          data-testid="voice-join"
        >
          <MicIcon />
          <span>{retry ? "Retry voice" : "Voice"}</span>
        </button>
        {voice.error && (
          <div className="voice-control__notice" role="alert" data-testid="voice-error">
            <span>{voice.error}</span>
            <button
              type="button"
              className="voice-control__dismiss"
              onClick={voice.dismissError}
              aria-label="Dismiss voice message"
            >
              ×
            </button>
          </div>
        )}
        <VoiceAudioSinks streams={voice.remoteStreams} />
      </div>
    );
  }

  if (voice.status === "requesting") {
    return (
      <div
        className="voice-control"
        data-testid="voice-control"
        data-status={voice.status}
      >
        <button
          type="button"
          className="btn btn--ghost btn--sm voice-control__join"
          disabled
          aria-label="Requesting microphone access"
          data-testid="voice-join"
        >
          <MicIcon />
          <span>Mic…</span>
        </button>
        <VoiceAudioSinks streams={voice.remoteStreams} />
      </div>
    );
  }

  return (
    <div
      className="voice-control"
      data-testid="voice-control"
      data-status={voice.status}
    >
      <div
        className="voice-control__active"
        role="group"
        aria-label="Voice chat controls"
      >
        <span
          className="voice-control__status"
          data-testid="voice-status"
          title={summary}
        >
          <i aria-hidden="true" />
          {joinedLabel}
        </span>
        <button
          type="button"
          className={`btn btn--ghost btn--sm voice-control__mute${voice.muted ? " is-muted" : ""}`}
          onClick={voice.toggleMute}
          aria-pressed={voice.muted}
          aria-label={voice.muted ? "Unmute microphone" : "Mute microphone"}
          title={voice.muted ? "Unmute microphone" : "Mute microphone"}
          data-testid="voice-mute"
        >
          <MicIcon muted={voice.muted} />
          <span>{voice.muted ? "Muted" : "Mic on"}</span>
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm voice-control__leave"
          onClick={voice.stop}
          aria-label="Leave voice chat"
          title="Leave voice chat and release the microphone"
          data-testid="voice-leave"
        >
          Leave
        </button>
      </div>
      <VoiceAudioSinks streams={voice.remoteStreams} />
    </div>
  );
}
