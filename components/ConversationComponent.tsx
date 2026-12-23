'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import AgoraRTC, {
  useRTCClient,
  useLocalMicrophoneTrack,
  useLocalCameraTrack,
  useRemoteUsers,
  useClientEvent,
  useJoin,
  usePublish,
  RemoteUser,
  UID,
} from 'agora-rtc-react';
import {
  AgoraVoiceAI,
  AgoraVoiceAIEvents,
  AgentState,
  MessageSalStatus,
  ThinkSpeakingAction,
  ThinkThinkingAction,
  TranscriptHelperMode,
  type TranscriptHelperItem,
  type UserTranscription,
  type AgentTranscription,
} from 'agora-agent-client-toolkit';
import { AgentVisualizer } from 'agora-agent-uikit';
import { MicButtonWithVisualizer } from 'agora-agent-uikit/rtc';
import { DEFAULT_AGENT_UID } from '@/lib/agora';
import {
  getCurrentInProgressMessage,
  getMessageList,
  mapAgentVisualizerState,
  normalizeTimestampMs,
  normalizeTranscript,
} from '@/lib/conversation';
import { MicrophoneSelector } from './MicrophoneSelector';
import {
  getConversationIssueSeverity,
  type ConnectionIssue,
} from './ConversationErrorCard';
import { ConnectionStatusPanel } from './ConnectionStatusPanel';
import { RoomLayout } from './room/RoomLayout';
import { CameraFeed } from './room/CameraFeed';
import { SpeechTimeline } from './room/SpeechTimeline';
import { CueColumn, VerdictPanel } from './room/CueColumn';
import {
  InterviewControls,
  ShareControls,
} from './room/ShareControls';
import { useSharedVideo } from '@/lib/cues/useSharedVideo';
import { useVoiceCues } from '@/lib/cues/voice';
import { useFaceCues } from '@/lib/cues/face';
import { analyzeTranscript } from '@/lib/cues/transcript';
import {
  QuickstartPipelineMetrics,
  type QuickstartAgentMetric,
} from './QuickstartPipelineMetrics';
import { QuickstartTranscriptPanel } from './QuickstartTranscriptPanel';
import type { ConversationComponentProps } from '@/types/conversation';

// Cap the displayed issues list to avoid overwhelming the UI during a cascade of errors.
const MAX_CONNECTION_ISSUES = 6;

// Sent as the user's turn when they press Get Feedback in an interview.
const FEEDBACK_REQUEST = "I'm done. Give me your feedback now.";

type AgoraRtcWithParameters = typeof AgoraRTC & {
  setParameter?: (key: string, value: unknown) => void;
};

// Payload shape for signaling-level errors forwarded by the agent over RTM.
// The `module` field identifies which backend subsystem (LLM / ASR / TTS) raised the error.
type RtmMessageErrorPayload = {
  object: 'message.error';
  module?: string;
  code?: number;
  message?: string;
  send_ts?: number;
};

// Payload shape for SAL (Session Abstraction Layer) registration status messages.
// VP_REGISTER_FAIL and VP_REGISTER_DUPLICATE indicate RTM channel subscription problems.
type RtmSalStatusPayload = {
  object: 'message.sal_status';
  status?: string;
  timestamp?: number;
};

// Type guard for RTM signaling-level error payloads (object: 'message.error').
function isRtmMessageErrorPayload(
  value: unknown,
): value is RtmMessageErrorPayload {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as { object?: unknown }).object === 'message.error'
  );
}

// Type guard for RTM SAL status payloads (object: 'message.sal_status').
function isRtmSalStatusPayload(value: unknown): value is RtmSalStatusPayload {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as { object?: unknown }).object === 'message.sal_status'
  );
}

export default function ConversationComponent({
  mode,
  agoraData,
  rtmClient,
  onTokenWillExpire,
  onEndConversation,
}: ConversationComponentProps) {
  const watch = mode === 'watch';
  const client = useRTCClient();
  const remoteUsers = useRemoteUsers();
  const [isEnabled, setIsEnabled] = useState(true);
  const [isAgentConnected, setIsAgentConnected] = useState(false);
  const [isConnectionDetailsOpen, setIsConnectionDetailsOpen] = useState(false);

  // Tracks granular RTC connection state for the status dot.
  // Agora states: DISCONNECTED | CONNECTING | CONNECTED | DISCONNECTING | RECONNECTING
  const [connectionState, setConnectionState] = useState<string>('CONNECTING');
  const agentUID = String(DEFAULT_AGENT_UID);
  const [joinedUID, setJoinedUID] = useState<UID>(0);

  // Transcript + agent state — managed with AgoraVoiceAI (see effect below).
  const [rawTranscript, setRawTranscript] = useState<
    TranscriptHelperItem<Partial<UserTranscription | AgentTranscription>>[]
  >([]);
  const [agentState, setAgentState] = useState<AgentState | null>(null);
  const [agentMetrics, setAgentMetrics] = useState<QuickstartAgentMetric[]>([]);
  const [connectionIssues, setConnectionIssues] = useState<ConnectionIssue[]>(
    [],
  );
  const addConnectionIssue = useCallback((issue: ConnectionIssue) => {
    setConnectionIssues((prev) => {
      const isDuplicate = prev.some(
        (x) =>
          x.agentUserId === issue.agentUserId &&
          x.code === issue.code &&
          x.message === issue.message &&
          Math.abs(x.timestamp - issue.timestamp) < 1500,
      );
      if (isDuplicate) return prev;
      return [issue, ...prev].slice(0, MAX_CONNECTION_ISSUES);
    });
  }, []);

  // Auto-open details panel as soon as a new issue is recorded.
  useEffect(() => {
    if (connectionIssues.length > 0) {
      setIsConnectionDetailsOpen(true);
    }
  }, [connectionIssues.length]);

  // StrictMode guard: delay `useJoin`'s ready flag until after the fake-unmount
  // cycle completes. React StrictMode fires cleanup synchronously before any
  // setTimeout callback, so the first (fake) mount's timeout is always cancelled.
  // Only the real second mount's timeout fires, meaning useJoin joins exactly once.
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const id = setTimeout(() => {
      if (!cancelled) setIsReady(true);
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
      setIsReady(false);
    };
  }, []);

  const { isConnected: joinSuccess } = useJoin(
    {
      appid: process.env.NEXT_PUBLIC_AGORA_APP_ID!,
      channel: agoraData.channel,
      token: agoraData.token,
      uid: parseInt(agoraData.uid, 10),
    },
    isReady,
  );

  // Create mic track only after the StrictMode fake-unmount cycle completes (isReady).
  // Passing `true` here creates two tracks in StrictMode — the first publishes, then
  // StrictMode cleanup closes it and the second takes over, causing a ~3s audio gap.
  // isReady uses the same setTimeout(fn,0) pattern as useJoin: StrictMode cleanup fires
  // synchronously before the timeout, so only the real second mount's timer fires.
  // Do NOT pass `isEnabled` — that ties track lifetime to mute state and breaks the Web Audio
  // graph inside MicButtonWithVisualizer. Mute uses track.setEnabled() only.
  const { localMicrophoneTrack } = useLocalMicrophoneTrack(isReady && !watch);

  // Camera for local analysis only. It is never passed to usePublish, so the
  // agent and the channel receive audio only. The hook owns the track lifecycle.
  const { localCameraTrack, error: cameraError } = useLocalCameraTrack(
    isReady && !watch,
  );
  const share = useSharedVideo(client, joinSuccess);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraMediaTrack = useMemo(
    () => localCameraTrack?.getMediaStreamTrack() ?? null,
    [localCameraTrack],
  );
  const micMediaTrack = useMemo(
    () => localMicrophoneTrack?.getMediaStreamTrack() ?? null,
    [localMicrophoneTrack],
  );
  const voiceCues = useVoiceCues(watch ? share.audioTrack : micMediaTrack);
  const feedTrack = watch ? share.videoTrack : cameraMediaTrack;
  const faceCues = useFaceCues(videoRef, !!feedTrack);

  // ENABLE_AUDIO_PTS is a module-level SDK parameter (not on the client instance).
  // It must be set before publishing audio for transcript timing to be accurate.
  useEffect(() => {
    if (!client) return;
    try {
      (AgoraRTC as AgoraRtcWithParameters).setParameter?.(
        'ENABLE_AUDIO_PTS',
        true,
      );
    } catch (error) {
      console.warn('Could not set ENABLE_AUDIO_PTS:', error);
    }
  }, [client]);

  // Track the auto-assigned RTC UID for token renewal and agent invite.
  useEffect(() => {
    if (joinSuccess && client) {
      const uid = client.uid;
      if (uid !== null && uid !== undefined) {
        setJoinedUID(uid);
      }
    }
  }, [joinSuccess, client]);

  // Initialize AgoraVoiceAI once the channel is joined.
  //
  // Gating on `isReady && joinSuccess` is critical for StrictMode safety:
  //   - `isReady` ensures we are past the initial fake-unmount cycle, so this
  //     effect only runs on the real mount (not the discarded fake one).
  //   - Once `isReady` is true, React does NOT double-invoke this effect for
  //     subsequent state changes (`joinSuccess` becoming true). That means
  //     AgoraVoiceAI.init() is called exactly once.
  useEffect(() => {
    if (!isReady || !joinSuccess) return;

    let cancelled = false;

    (async () => {
      try {
        const ai = await AgoraVoiceAI.init({
          rtcEngine: client,
          rtmEngine: rtmClient,
          renderMode: TranscriptHelperMode.TEXT,
          enableLog: true,
        });

        if (cancelled) {
          try {
            if (AgoraVoiceAI.getInstance() === ai) {
              // Tear down only the instance created by this effect run.
              ai.unsubscribe();
              ai.destroy();
            }
          } catch {}
          return;
        }

        ai.on(AgoraVoiceAIEvents.TRANSCRIPT_UPDATED, (t) => {
          setRawTranscript([...t]);
        });
        // Agent state drives the visualizer, independent of RTC audio presence.
        ai.on(AgoraVoiceAIEvents.AGENT_STATE_CHANGED, (_, event) =>
          setAgentState(event.state),
        );
        // The service can end a very long manual turn by itself.
        ai.on(AgoraVoiceAIEvents.AGENT_MANUAL_EOS, () => setTurn('awaiting'));
        ai.on(AgoraVoiceAIEvents.AGENT_METRICS, (_, metrics) => {
          setAgentMetrics((prev) => [...prev, metrics].slice(-8));
        });
        ai.on(AgoraVoiceAIEvents.MESSAGE_ERROR, (agentUserId, error) => {
          addConnectionIssue({
            id: `${Date.now()}-${agentUserId}-message-error-${error.code}`,
            source: 'rtm',
            agentUserId,
            code: error.code,
            message: error.message,
            timestamp: normalizeTimestampMs(error.timestamp),
          });
        });
        // SAL status: capture raw RTM messages so message.sal_status surfaces even if higher-level events don't.
        ai.on(
          AgoraVoiceAIEvents.MESSAGE_SAL_STATUS,
          (agentUserId, salStatus) => {
            if (
              salStatus.status === MessageSalStatus.VP_REGISTER_FAIL ||
              salStatus.status === MessageSalStatus.VP_REGISTER_DUPLICATE
            ) {
              addConnectionIssue({
                id: `${Date.now()}-${agentUserId}-sal-${salStatus.status}`,
                source: 'rtm',
                agentUserId,
                code: salStatus.status,
                message: `SAL status: ${salStatus.status}`,
                timestamp: normalizeTimestampMs(salStatus.timestamp),
              });
            }
          },
        );
        // Agent error: capture raw RTM messages so message.error surfaces even if higher-level events don't.
        ai.on(AgoraVoiceAIEvents.AGENT_ERROR, (agentUserId, error) => {
          addConnectionIssue({
            id: `${Date.now()}-${agentUserId}-agent-error-${error.code}`,
            source: 'agent',
            agentUserId,
            code: error.code,
            message: `${error.type}: ${error.message}`,
            timestamp: normalizeTimestampMs(error.timestamp),
          });
        });
        // subscribeMessage binds the toolkit to both RTC stream messages and RTM payloads.
        ai.subscribeMessage(agoraData.channel);
      } catch (error) {
        if (!cancelled) {
          console.error('[AgoraVoiceAI] init failed:', error);
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        const ai = AgoraVoiceAI.getInstance();
        if (ai) {
          ai.unsubscribe();
          ai.destroy();
        }
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, joinSuccess]);

  // Watch mode: the client opens and closes the listening turn, so the agent
  // stays silent while the video plays and answers only when asked.
  //   idle -> open (listening) -> awaiting (asked) -> idle once it has answered
  const [turn, setTurn] = useState<'idle' | 'open' | 'awaiting'>('idle');
  const sharing = !!share.audioTrack;
  const agentBusy = agentState === 'speaking' || agentState === 'thinking';

  useEffect(() => {
    // Opening the turn also cuts the greeting short, so no speech is missed.
    if (!watch || !sharing || !isAgentConnected || turn !== 'idle') return;
    const id = setTimeout(async () => {
      try {
        await AgoraVoiceAI.getInstance().manualSOS(agentUID);
        setTurn('open');
      } catch (error) {
        console.error('Could not start listening:', error);
      }
    }, 0);
    return () => clearTimeout(id);
  }, [watch, sharing, isAgentConnected, turn, agentUID]);

  // Return to idle after the answer, or after a grace period if none came.
  const answeredRef = useRef(false);
  useEffect(() => {
    if (turn !== 'awaiting') {
      answeredRef.current = false;
      return;
    }
    if (agentBusy) {
      answeredRef.current = true;
      return;
    }
    const id = setTimeout(
      () => setTurn('idle'),
      answeredRef.current ? 500 : 10_000,
    );
    return () => clearTimeout(id);
  }, [turn, agentBusy]);

  const handleAsk = useCallback(async () => {
    try {
      await AgoraVoiceAI.getInstance().manualEOS(agentUID);
      setTurn('awaiting');
    } catch (error) {
      console.error('Could not ask the agent:', error);
    }
  }, [agentUID]);

  // Cut the agent off mid-thought or mid-sentence. In watch mode the turn goes
  // back to idle, which starts listening to the video again.
  const handleStopAgent = useCallback(async () => {
    try {
      await AgoraVoiceAI.getInstance().interrupt(agentUID);
      setTurn((t) => (t === 'awaiting' ? 'idle' : t));
    } catch (error) {
      console.error('Could not stop the agent:', error);
    }
  }, [agentUID]);

  const handleGetFeedback = useCallback(async () => {
    try {
      await AgoraVoiceAI.getInstance().think(agentUID, {
        text: FEEDBACK_REQUEST,
        onThinkingAction: ThinkThinkingAction.INTERRUPT,
        onSpeakingAction: ThinkSpeakingAction.INTERRUPT,
      });
    } catch (error) {
      console.error('Could not ask for feedback:', error);
    }
  }, [agentUID]);

  const stopShare = share.stop;
  const handleStopSharing = useCallback(() => {
    // Close the open turn so whatever was heard still gets an answer.
    if (turn === 'open') void handleAsk();
    stopShare();
  }, [turn, handleAsk, stopShare]);

  // Raw RTM parsing is kept as a fallback for signaling-level errors and SAL status.
  useEffect(() => {
    const handleRtmMessage = (event: {
      message: string | Uint8Array;
      publisher: string;
    }) => {
      const payloadText =
        typeof event.message === 'string'
          ? event.message
          : new TextDecoder().decode(event.message);

      let parsed: unknown;
      try {
        parsed = JSON.parse(payloadText);
      } catch {
        return;
      }

      if (isRtmMessageErrorPayload(parsed)) {
        const p = parsed;
        addConnectionIssue({
          id: `${Date.now()}-${event.publisher}-rtm-msg-error-${p.code ?? 'unknown'}`,
          source: 'rtm-signaling',
          agentUserId: event.publisher,
          code: p.code ?? 'unknown',
          message: `${p.module ?? 'unknown'}: ${p.message ?? 'Unknown signaling error'}`,
          timestamp: normalizeTimestampMs(p.send_ts ?? Date.now()),
        });
        return;
      }

      if (isRtmSalStatusPayload(parsed)) {
        const p = parsed;
        if (
          p.status === 'VP_REGISTER_FAIL' ||
          p.status === 'VP_REGISTER_DUPLICATE'
        ) {
          addConnectionIssue({
            id: `${Date.now()}-${event.publisher}-rtm-sal-${p.status}`,
            source: 'rtm-signaling',
            agentUserId: event.publisher,
            code: p.status,
            message: `SAL status: ${p.status}`,
            timestamp: normalizeTimestampMs(p.timestamp ?? Date.now()),
          });
        }
      }
    };

    rtmClient.addEventListener('message', handleRtmMessage);
    return () => {
      rtmClient.removeEventListener('message', handleRtmMessage);
    };
  }, [rtmClient, addConnectionIssue]);

  // The toolkit uses uid="0" for local user speech — remap to actual RTC UID
  // so the transcript panel renders user messages on the correct side.
  // Also normalize punctuation spacing for display when upstream text arrives compacted.
  const transcript = useMemo(() => {
    return normalizeTranscript(rawTranscript, String(client.uid));
  }, [rawTranscript, client.uid]);

  // Completed (END + INTERRUPTED) messages shown as history.
  // INTERRUPTED must be included — if the agent's first turn is cut off,
  // messageList stays empty and the first interrupted turn is never shown.
  const messageList = useMemo(() => getMessageList(transcript), [transcript]);

  const currentInProgressMessage = useMemo(() => {
    // The live partial turn renders separately from the completed history list.
    return getCurrentInProgressMessage(transcript);
  }, [transcript]);

  // Publish local mic once the track exists; usePublish waits for RTC connection.
  usePublish([localMicrophoneTrack]);

  useClientEvent(client, 'user-joined', (user) => {
    if (user.uid.toString() === agentUID) setIsAgentConnected(true);
  });

  useClientEvent(client, 'user-left', (user) => {
    if (user.uid.toString() === agentUID) setIsAgentConnected(false);
  });

  // Sync isAgentConnected with remoteUsers (covers cases where user-joined/left are missed)
  useEffect(() => {
    const isAgentInRemoteUsers = remoteUsers.some(
      (user) => user.uid.toString() === agentUID,
    );
    setIsAgentConnected(isAgentInRemoteUsers);
  }, [remoteUsers, agentUID]);

  useClientEvent(client, 'connection-state-change', (curState) => {
    setConnectionState(curState);
  });

  const connectionSeverity = useMemo<'normal' | 'warning' | 'error'>(() => {
    // RTC transport problems take precedence; otherwise derive severity from captured issues.
    if (
      connectionState === 'DISCONNECTED' ||
      connectionState === 'DISCONNECTING'
    ) {
      return 'error';
    }
    if (
      connectionState === 'CONNECTING' ||
      connectionState === 'RECONNECTING'
    ) {
      return 'warning';
    }
    if (connectionIssues.length === 0) {
      return 'normal';
    }
    return connectionIssues.some(
      (issue) => getConversationIssueSeverity(issue) === 'error',
    )
      ? 'error'
      : 'warning';
  }, [connectionState, connectionIssues]);

  const visualizerState = useMemo(
    () =>
      mapAgentVisualizerState(agentState, isAgentConnected, connectionState),
    [agentState, isAgentConnected, connectionState],
  );

  /**
   * Mute/unmute via track.setEnabled() only — usePublish owns publish state.
   * If we also unpublish in the toggle, usePublish and the button fight each other
   * and break the MicButtonWithVisualizer Web Audio graph.
   */
  const handleMicToggle = useCallback(async () => {
    const next = !isEnabled;
    const track = localMicrophoneTrack;
    if (!track) {
      setIsEnabled(next);
      return;
    }
    try {
      await track.setEnabled(next);
      setIsEnabled(next);
    } catch (error) {
      console.error('Failed to toggle microphone:', error);
    }
  }, [isEnabled, localMicrophoneTrack]);

  const handleTokenWillExpire = useCallback(async () => {
    if (!onTokenWillExpire || !joinedUID) return;
    try {
      // RTC and RTM renew independently, but the quickstart fetches both in one request.
      const { rtcToken, rtmToken } = await onTokenWillExpire(
        joinedUID.toString(),
      );
      await client?.renewToken(rtcToken);
      await rtmClient.renewToken(rtmToken);
    } catch (error) {
      console.error('Failed to renew Agora token:', error);
    }
  }, [client, onTokenWillExpire, joinedUID, rtmClient]);

  useClientEvent(client, 'token-privilege-will-expire', handleTokenWillExpire);

  const handleEndConversation = useCallback(async () => {
    onEndConversation();
  }, [onEndConversation]);

  // Interview context derived from the transcript.
  const userTexts = useMemo(
    () =>
      messageList
        .filter(
          (m) => String(m.uid) !== agentUID && m.text !== FEEDBACK_REQUEST,
        )
        .map((m) => m.text ?? ''),
    [messageList, agentUID],
  );
  // A watched video is one long open turn, so count its live text as well.
  const liveUserText =
    currentInProgressMessage &&
    String(currentInProgressMessage.uid) !== agentUID
      ? (currentInProgressMessage.text ?? '')
      : '';
  const transcriptCues = useMemo(
    () =>
      analyzeTranscript(
        watch && liveUserText ? [...userTexts, liveUserText] : userTexts,
      ),
    [userTexts, liveUserText, watch],
  );
  // The live turn reads as finished between sentences, so check who spoke last.
  const lastMessage =
    currentInProgressMessage ?? messageList[messageList.length - 1];
  const heardSinceAnswer =
    !!lastMessage?.text?.trim() && String(lastMessage.uid) !== agentUID;
  const latestStatement = useMemo(() => {
    const text = liveUserText || userTexts[userTexts.length - 1] || '';
    const sentences = text.match(/[^.!?]+[.!?]+/g) ?? [];
    return (
      sentences
        .map((x) => x.trim())
        .reverse()
        .find((x) => x.split(/\s+/).length >= 4) ?? null
    );
  }, [liveUserText, userTexts]);
  const claim = useMemo(
    () =>
      userTexts.find((t) => t.trim().split(/\s+/).length >= 4)?.trim() ?? null,
    [userTexts],
  );
  const agentTexts = useMemo(
    () =>
      messageList
        .filter((m) => String(m.uid) === agentUID)
        .map((m) => (m.text ?? '').trim())
        .filter(Boolean),
    [messageList, agentUID],
  );
  const lastAgentText = agentTexts[agentTexts.length - 1] ?? null;
  const question =
    agentTexts.length > 1 &&
    lastAgentText?.includes('?') &&
    !/deliberate deception/i.test(lastAgentText) // the verdict is not a question
      ? lastAgentText
      : null;
  const verdict = useMemo(() => {
    if (watch) {
      // Every answer after the first thing heard is feedback on the video.
      const firstHeard = messageList.findIndex(
        (m) => String(m.uid) !== agentUID && m.text?.trim(),
      );
      if (firstHeard < 0) return null;
      return (
        messageList
          .slice(firstHeard)
          .filter((m) => String(m.uid) === agentUID && m.text?.trim())
          .pop()
          ?.text?.trim() ?? null
      );
    }
    const v = [...agentTexts]
      .reverse()
      .find((t) => /deliberate deception/i.test(t));
    return v ?? null;
  }, [agentTexts, messageList, agentUID, watch]);

  // Long turns keep growing, so captions show the most recent words.
  const fullCaption = currentInProgressMessage?.text?.trim() || '';
  const caption =
    fullCaption.length > 140
      ? `…${fullCaption.slice(-140).replace(/^\S*\s/, '')}`
      : fullCaption || null;
  const captionSpeaker = currentInProgressMessage
    ? String(currentInProgressMessage.uid) === agentUID
      ? 'Quinn'
      : watch
        ? 'Video'
        : 'You'
    : null;

  const AGENT_STATE_LABEL: Record<string, string> = {
    listening: 'Listening',
    analyzing: 'Thinking',
    talking: watch ? 'Speaking' : 'Asking',
    ambient: 'Waiting',
    joining: 'Joining',
    'not-joined': 'Not in the room yet',
    disconnected: 'Disconnected',
  };

  return (
    <RoomLayout
      statusPanel={
        <ConnectionStatusPanel
          connectionState={connectionState}
          connectionSeverity={connectionSeverity}
          connectionIssues={connectionIssues}
          isOpen={isConnectionDetailsOpen}
          onToggle={() => setIsConnectionDetailsOpen((open) => !open)}
        />
      }
      pipelineMetrics={<QuickstartPipelineMetrics metrics={agentMetrics} />}
      transcriptPanel={
        <QuickstartTranscriptPanel
          messageList={messageList}
          currentInProgressMessage={currentInProgressMessage}
          agentUID={agentUID}
          userLabel={watch ? 'Video' : 'You'}
          emptyText={
            watch ? 'Share a video to see its transcript here.' : undefined
          }
        />
      }
      agentVisualizer={
        <>
          <AgentVisualizer state={visualizerState} size="sm" />
          {remoteUsers.map((user) => (
            <div key={user.uid} className="hidden">
              <RemoteUser user={user} />
            </div>
          ))}
        </>
      }
      agentStateLabel={
        watch && turn === 'open' && !agentBusy
          ? 'Listening to the video'
          : (AGENT_STATE_LABEL[visualizerState] ?? 'Waiting')
      }
      camera={
        <CameraFeed
          videoRef={videoRef}
          track={feedTrack}
          shared={watch}
          emptyText={
            watch
              ? 'Press Share Video, choose a browser tab, and keep “Also share tab audio” on.'
              : undefined
          }
          face={faceCues}
          caption={caption}
          captionSpeaker={captionSpeaker}
          cameraError={
            watch
              ? share.error
              : cameraError
                ? 'Camera unavailable. Allow camera access to see face cues; the interview still works with audio only.'
                : null
          }
        />
      }
      timeline={
        <SpeechTimeline
          timeline={voiceCues.timeline}
          lastPauseS={voiceCues.lastPauseS}
          pauseCount={voiceCues.pauseCount}
        />
      }
      controls={
        watch ? (
          <ShareControls
            sharing={sharing}
            canAsk={turn === 'open' && heardSinceAnswer}
            canStopAgent={agentBusy || turn === 'awaiting'}
            onShare={share.start}
            onStop={handleStopSharing}
            onAsk={handleAsk}
            onStopAgent={handleStopAgent}
          />
        ) : (
          <div
            className="flex flex-wrap items-center justify-end gap-2"
            role="group"
            aria-label="Interview controls"
          >
            <InterviewControls
              canAsk={isAgentConnected && !!claim}
              canStopAgent={agentBusy}
              onAsk={handleGetFeedback}
              onStopAgent={handleStopAgent}
            />
            <div className="conversation-mic-host flex items-center justify-center">
              <MicButtonWithVisualizer
                isEnabled={isEnabled}
                setIsEnabled={setIsEnabled}
                track={localMicrophoneTrack}
                onToggle={handleMicToggle}
                className="overflow-visible"
                aria-label={isEnabled ? 'Mute microphone' : 'Unmute microphone'}
                enabledColor="hsl(var(--primary))"
                disabledColor="hsl(var(--destructive))"
              />
            </div>
            <MicrophoneSelector localMicrophoneTrack={localMicrophoneTrack} />
          </div>
        )
      }
      cues={
        <CueColumn
          watch={watch}
          claim={watch ? latestStatement : claim}
          question={watch ? null : question}
          voice={voiceCues}
          face={faceCues}
          words={transcriptCues}
        />
      }
      verdict={<VerdictPanel verdict={verdict} watch={watch} />}
      onEndConversation={handleEndConversation}
    />
  );
}
