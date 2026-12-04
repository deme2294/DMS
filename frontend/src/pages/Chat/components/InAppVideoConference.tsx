import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { fetchWebrtcConfig, type ChatRoom } from '../../../api/chatApi';
import { getRoleColor, getAvatarGradient } from '../types';
import styles from '../ChatPage.module.css';

interface InAppVideoConferenceProps {
  room: ChatRoom;
  currentUser: any;
  socket: Socket | null;
  onLeave: () => void;
  onSwitchToChat: () => void;
  onOpenInviteModal?: () => void;
  onStartNewVideoConference?: () => void;
  isWholePageMode?: boolean;
  onToggleWholePageMode?: () => void;
}

interface PeerConnectionState {
  socketId: string;
  user: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    role: string;
  };
  peerConnection: RTCPeerConnection;
  remoteStream?: MediaStream;
  isMicMuted?: boolean;
  isCameraOff?: boolean;
  isScreenSharing?: boolean;
}

// Dynamic ICE Server Configuration with Google STUN + Cloudflare + Environment TURN Relay support
const getIceServers = (): RTCConfiguration => {
  try {
    const customIce = (import.meta as any).env?.VITE_ICE_SERVERS;
    if (customIce) {
      const parsed = typeof customIce === 'string' ? JSON.parse(customIce) : customIce;
      if (Array.isArray(parsed) && parsed.length) {
        return { iceServers: parsed };
      }
    }
  } catch (e) {
    console.warn('[WebRTC] Custom VITE_ICE_SERVERS parse error, using default STUN:', e);
  }

  return {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  };
};

const getMediaErrorMessage = (err: any): string => {
  if (
    typeof window !== 'undefined' &&
    !window.isSecureContext &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return 'Camera and microphone access requires an HTTPS connection. When accessing DMS on your VPS, an SSL/TLS certificate (HTTPS) must be configured in Nginx.';
  }

  const errName = err?.name || '';
  switch (errName) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Camera or microphone access was blocked. Please click the camera/lock icon in your browser address bar and choose "Allow".';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No camera or microphone device was found. Please connect a webcam or headset and try again.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'Camera or microphone is already in use by another application (e.g. Zoom, Teams, or another browser tab). Please close other apps and retry.';
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'The requested camera resolution or frame rate is not supported by your hardware device.';
    case 'SecurityError':
      return 'Media access was denied due to browser security restrictions or insecure HTTP origin.';
    default:
      return err?.message || 'Could not acquire local camera or microphone permissions.';
  }
};

// High-Definition Studio Voice Audio Processing
const HIGH_QUALITY_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  sampleRate: 48000,
  channelCount: 1,
  // @ts-ignore
  googEchoCancellation: true,
  // @ts-ignore
  googAutoGainControl: true,
  // @ts-ignore
  googNoiseSuppression: true,
  // @ts-ignore
  googHighpassFilter: true,
  // @ts-ignore
  googTypingNoiseDetection: true,
};

// Enhance Opus audio SDP to 128kbps crystal voice with in-band forward error correction
const enhanceOpusSDP = (sdp: string): string => {
  return sdp.replace(/a=fmtp:(\d+)(.*)/g, (fullMatch, pt, rest) => {
    if (sdp.includes(`a=rtpmap:${pt} opus/48000`)) {
      let params = rest;
      if (!params.includes('useinbandfec=')) params += ';useinbandfec=1';
      if (!params.includes('maxaveragebitrate=')) params += ';maxaveragebitrate=128000';
      if (!params.includes('sprop-stereo=')) params += ';sprop-stereo=1';
      if (!params.includes('stereo=')) params += ';stereo=1';
      if (!params.includes('cbr=')) params += ';cbr=1';
      if (!params.includes('minptime=')) params += ';minptime=10';
      return `a=fmtp:${pt}${params}`;
    }
    return fullMatch;
  });
};

// Synthesize pleasant, crystal-clear entrance chime via Web Audio API
const playAudioChime = (type: 'join' | 'leave') => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    if (type === 'join') {
      // Harmonic 3-tone chime (C5 523.25Hz -> E5 659.25Hz -> G5 783.99Hz)
      const freqs = [523.25, 659.25, 783.99];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0, now + idx * 0.09);
        gain.gain.linearRampToValueAtTime(0.12, now + idx * 0.09 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.5);
      });
    } else {
      // Subtle downward leave cue
      const freqs = [659.25, 523.25];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.1);
        gain.gain.setValueAtTime(0, now + idx * 0.1);
        gain.gain.linearRampToValueAtTime(0.09, now + idx * 0.1 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.1 + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.1);
        osc.stop(now + idx * 0.1 + 0.45);
      });
    }
  } catch {
    // Graceful fallback if AudioContext requires user gesture
  }
};

export const InAppVideoConference: React.FC<InAppVideoConferenceProps> = ({
  room,
  currentUser,
  socket,
  onLeave,
  onSwitchToChat,
  onOpenInviteModal,
  onStartNewVideoConference,
  isWholePageMode,
  onToggleWholePageMode,
}) => {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [peers, setPeers] = useState<Map<string, PeerConnectionState>>(new Map());
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [screenNotice, setScreenNotice] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [speakingPeers, setSpeakingPeers] = useState<Set<string>>(new Set());
  const [isLocalSpeaking, setIsLocalSpeaking] = useState(false);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoDeviceId, setSelectedVideoDeviceId] = useState<string>('');

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const peersRef = useRef<Map<string, PeerConnectionState>>(new Map());
  const audioContextRef = useRef<AudioContext | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const isMicMutedRef = useRef(false);
  const isCameraOffRef = useRef(false);
  const isScreenSharingRef = useRef(false);
  const candidateQueueRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const ignoreOfferRef = useRef<Map<string, boolean>>(new Map());
  const iceConfigRef = useRef<RTCConfiguration>(getIceServers());
  const screenNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (screenNoticeTimerRef.current) clearTimeout(screenNoticeTimerRef.current);
    };
  }, []);

  // Fetch runtime ICE/TURN configuration from backend so Kubernetes / Docker env config applies without image rebuilds
  useEffect(() => {
    let active = true;
    fetchWebrtcConfig()
      .then((res) => {
        const servers = res.data?.data?.iceServers;
        if (active && Array.isArray(servers) && servers.length > 0) {
          iceConfigRef.current = { iceServers: servers };
        }
      })
      .catch(() => {
        // Keep VITE_ICE_SERVERS / default STUN fallback
      });
    return () => {
      active = false;
    };
  }, []);

  const emitVideoJoin = useCallback(() => {
    if (!socket?.connected) return;
    socket.emit('video-join', {
      roomId: room.id,
      peerInfo: {
        isMicMuted: isMicMutedRef.current,
        isCameraOff: isCameraOffRef.current,
        isScreenSharing: isScreenSharingRef.current,
      },
    });
  }, [socket, room.id]);

  // Keep refs in sync with state
  useEffect(() => { peersRef.current = peers; }, [peers]);
  useEffect(() => { localStreamRef.current = localStream; }, [localStream]);
  useEffect(() => { screenStreamRef.current = screenStream; }, [screenStream]);
  useEffect(() => { isMicMutedRef.current = isMicMuted; }, [isMicMuted]);
  useEffect(() => { isCameraOffRef.current = isCameraOff; }, [isCameraOff]);
  useEffect(() => { isScreenSharingRef.current = isScreenSharing; }, [isScreenSharing]);

  // Ensure local video element always receives and plays the active camera stream whenever rendered
  useEffect(() => {
    if (localVideoRef.current && localStream && !isCameraOff) {
      if (localVideoRef.current.srcObject !== localStream) {
        localVideoRef.current.srcObject = localStream;
      }
      localVideoRef.current.play().catch(() => {});
    }
  }, [localStream, isCameraOff, isScreenSharing]);

  // Enumerate video input devices for camera browsing/selection
  const refreshVideoDevices = useCallback(async () => {
    if (navigator.mediaDevices?.enumerateDevices) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const cams = devices.filter((d) => d.kind === 'videoinput');
        setVideoDevices(cams);
        if (cams.length > 0 && !selectedVideoDeviceId) {
          setSelectedVideoDeviceId(cams[0].deviceId);
        }
      } catch (err) {
        console.warn('[InAppVideo] Device enumeration warning:', err);
      }
    }
  }, [selectedVideoDeviceId]);

  useEffect(() => {
    refreshVideoDevices();
  }, [localStream, refreshVideoDevices]);

  // Reliable helper to find active video sender across direct senders and transceivers
  const findVideoSender = (pc: RTCPeerConnection): RTCRtpSender | null => {
    const direct = pc.getSenders().find((s) => s.track?.kind === 'video');
    if (direct) return direct;

    const transceivers = pc.getTransceivers();
    const videoTransceiver = transceivers.find(
      (t) => t.receiver?.track?.kind === 'video' || t.sender?.track?.kind === 'video' || (t as any).mid === 'video'
    );
    if (videoTransceiver?.sender) return videoTransceiver.sender;

    return pc.getSenders().find((s) => (s as any).kind === 'video') || null;
  };

  // 1. Initialize Local Media Stream with Resilient Multi-Tier Fallback
  useEffect(() => {
    let stream: MediaStream | null = null;
    let isCancelled = false;

    const startMedia = async () => {
      setMediaError(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Webcam & audio media devices are not supported or blocked in this browser context.');
        }

        try {
          // Tier 1: Ideal HD video constraints with high fidelity audio
          stream = await navigator.mediaDevices.getUserMedia({
            video: selectedVideoDeviceId
              ? { deviceId: { exact: selectedVideoDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
              : { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } },
            audio: HIGH_QUALITY_AUDIO_CONSTRAINTS,
          });
        } catch (hdErr) {
          console.warn('[InAppVideo] HD video acquisition failed, attempting standard constraints:', hdErr);
          try {
            // Tier 2: Standard video and audio constraints (broadest compatibility across laptop/USB webcams)
            stream = await navigator.mediaDevices.getUserMedia({
              video: selectedVideoDeviceId ? { deviceId: { exact: selectedVideoDeviceId } } : true,
              audio: true,
            });
          } catch (stdErr) {
            console.warn('[InAppVideo] Standard video/audio failed, attempting basic video only:', stdErr);
            // Tier 3: Basic video only
            stream = await navigator.mediaDevices.getUserMedia({ video: true });
          }
        }

        if (isCancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        setLocalStream(stream);
        setIsCameraOff(false);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }

        // Play entrance sound cue for entering user
        playAudioChime('join');

        // Join video room via Socket.IO
        isCameraOffRef.current = false;
        emitVideoJoin();
      } catch (err: any) {
        console.warn('[InAppVideo] getUserMedia video failed, attempting audio-only fallback:', err);
        try {
          if (!navigator.mediaDevices?.getUserMedia) {
            const isHttp = window.location.protocol === 'http:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';
            throw new Error(isHttp ? 'Webcam and mic require an HTTPS connection or localhost.' : 'Webcam and mic devices are not available.');
          }
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!isCancelled) {
            setLocalStream(stream);
            setIsCameraOff(true);
            isCameraOffRef.current = true;
            playAudioChime('join');
            emitVideoJoin();
          }
        } catch (err2: any) {
          console.error('[InAppVideo] No camera or mic available:', err2);
          const msg = getMediaErrorMessage(err2 || err);
          setMediaError(msg);
          setIsCameraOff(true);
          setIsMicMuted(true);
          isCameraOffRef.current = true;
          isMicMutedRef.current = true;
          emitVideoJoin();
        }
      }
    };

    startMedia();

    return () => {
      isCancelled = true;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (socket?.connected) {
        socket.emit('video-leave', { roomId: room.id });
      }
      peersRef.current.forEach((p) => p.peerConnection.close());
      candidateQueueRef.current.clear();
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => {});
      }
    };
  }, [room.id, socket]);

  // 2. Real-time Voice Activity Detection (Local & Remote Volume Levels)
  useEffect(() => {
    let animId: number;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    audioContextRef.current = ctx;

    let localAnalyser: AnalyserNode | null = null;
    let localSource: MediaStreamAudioSourceNode | null = null;

    if (localStream && !isMicMuted) {
      const audioTrack = localStream.getAudioTracks()[0];
      if (audioTrack && audioTrack.enabled) {
        try {
          localSource = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
          localAnalyser = ctx.createAnalyser();
          localAnalyser.fftSize = 256;
          localSource.connect(localAnalyser);
        } catch (e) {
          console.warn('[VoiceActivity] Local analyser error:', e);
        }
      }
    }

    // Connect remote peer audio streams
    const remoteAnalysers: { socketId: string; analyser: AnalyserNode }[] = [];
    peers.forEach((peer, socketId) => {
      if (peer.remoteStream && !peer.isMicMuted) {
        const audioTrack = peer.remoteStream.getAudioTracks()[0];
        if (audioTrack && audioTrack.enabled) {
          try {
            const source = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            remoteAnalysers.push({ socketId, analyser });
          } catch (e) {
            console.warn('[VoiceActivity] Remote analyser error:', e);
          }
        }
      }
    });

    const dataArray = new Uint8Array(128);
    let lastSampleTime = 0;
    let prevLocalSpeaking = false;
    let prevSpeakingSet = new Set<string>();

    const setsEqual = (a: Set<string>, b: Set<string>) => {
      if (a.size !== b.size) return false;
      for (const item of a) {
        if (!b.has(item)) return false;
      }
      return true;
    };

    const checkAudioLevels = (now: number) => {
      // Sample audio meters at ~8Hz instead of forcing React re-renders 60 times/sec
      if (now - lastSampleTime >= 120) {
        lastSampleTime = now;

        let localSpeaking = false;
        if (localAnalyser && !isMicMuted) {
          localAnalyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          localSpeaking = sum / dataArray.length > 15;
        }
        if (localSpeaking !== prevLocalSpeaking) {
          prevLocalSpeaking = localSpeaking;
          setIsLocalSpeaking(localSpeaking);
        }

        const activeSpeakers = new Set<string>();
        remoteAnalysers.forEach(({ socketId, analyser }) => {
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          if (sum / dataArray.length > 15) {
            activeSpeakers.add(socketId);
          }
        });
        if (!setsEqual(activeSpeakers, prevSpeakingSet)) {
          prevSpeakingSet = activeSpeakers;
          setSpeakingPeers(activeSpeakers);
        }
      }

      animId = requestAnimationFrame(checkAudioLevels);
    };

    animId = requestAnimationFrame(checkAudioLevels);

    return () => {
      cancelAnimationFrame(animId);
      if (ctx.state !== 'closed') {
        ctx.close().catch(() => {});
      }
    };
  }, [localStream, isMicMuted, peers]);

  // 3. WebRTC Peer Connection Helper with HD Audio & Perfect Negotiation
  const createPeerConnection = useCallback(
    (targetSocketId: string, _peerUser: any): RTCPeerConnection => {
      const pc = new RTCPeerConnection(iceConfigRef.current || getIceServers());

      // 1. Audio: always attach microphone track if available, else ensure audio transceiver exists
      const audioTrack = localStreamRef.current?.getAudioTracks()[0];
      if (audioTrack && localStreamRef.current) {
        pc.addTrack(audioTrack, localStreamRef.current);
      } else {
        pc.addTransceiver('audio', { direction: 'sendrecv' });
      }

      // 2. Video: attach screen track if sharing, else camera if available, or add transceiver
      const activeVideoTrack = isScreenSharingRef.current && screenStreamRef.current
        ? screenStreamRef.current.getVideoTracks()[0]
        : (!isCameraOffRef.current && localStreamRef.current ? localStreamRef.current.getVideoTracks()[0] : null);

      if (activeVideoTrack) {
        const activeStream = (isScreenSharingRef.current && screenStreamRef.current)
          ? screenStreamRef.current
          : localStreamRef.current!;
        pc.addTrack(activeVideoTrack, activeStream);
      } else {
        pc.addTransceiver('video', { direction: 'sendrecv' });
      }

      // 3. Handle remote stream tracks (preserves both audio and video without overwriting)
      pc.ontrack = (event) => {
        setPeers((prev) => {
          const next = new Map(prev);
          const existing = next.get(targetSocketId);
          if (!existing) return prev;

          let stream = existing.remoteStream;
          if (!stream) {
            stream = event.streams[0] || new MediaStream();
          }

          if (!stream.getTracks().some((t) => t.id === event.track.id)) {
            const sameKindTracks = stream.getTracks().filter((t) => t.kind === event.track.kind);
            sameKindTracks.forEach((oldT) => stream!.removeTrack(oldT));
            stream.addTrack(event.track);
          }

          const combinedStream = new MediaStream(stream.getTracks());
          next.set(targetSocketId, { ...existing, remoteStream: combinedStream });
          return next;
        });
      };

      // 4. Handle ICE candidates with peer state metadata
      pc.onicecandidate = (event) => {
        if (event.candidate && socket?.connected) {
          socket.emit('video-signal', {
            to: targetSocketId,
            signal: { candidate: event.candidate },
            peerInfo: {
              isMicMuted: isMicMutedRef.current,
              isCameraOff: isCameraOffRef.current,
              isScreenSharing: isScreenSharingRef.current,
            },
          });
        }
      };

      // 4b. Handle renegotiation / ICE restarts cleanly
      pc.onnegotiationneeded = async () => {
        if (!socket?.connected || pc.signalingState !== 'stable') return;
        try {
          makingOfferRef.current.set(targetSocketId, true);
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: true,
          });
          if (pc.signalingState !== 'stable') return;
          const enhancedSdp = enhanceOpusSDP(offer.sdp || '');
          await pc.setLocalDescription({ type: 'offer', sdp: enhancedSdp });
          socket.emit('video-signal', {
            to: targetSocketId,
            signal: { sdp: pc.localDescription },
            peerInfo: {
              isMicMuted: isMicMutedRef.current,
              isCameraOff: isCameraOffRef.current,
              isScreenSharing: isScreenSharingRef.current,
            },
          });
        } catch (err) {
          console.warn(`[WebRTC] onnegotiationneeded error with ${targetSocketId}:`, err);
        } finally {
          makingOfferRef.current.set(targetSocketId, false);
        }
      };

      // 5. Monitor ICE connection state changes & handle restarts
      pc.oniceconnectionstatechange = () => {
        const iceState = pc.iceConnectionState;
        console.log(`[WebRTC] ICE Connection State with ${targetSocketId}: ${iceState}`);
        if (iceState === 'failed') {
          console.warn(`[WebRTC] ICE failed with ${targetSocketId}, attempting restartIce...`);
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      };

      // 6. Monitor overall PeerConnection state
      pc.onconnectionstatechange = () => {
        const connState = pc.connectionState;
        console.log(`[WebRTC] Peer Connection State with ${targetSocketId}: ${connState}`);
        if (connState === 'connected') {
          setMediaError((prev) =>
            prev && prev.includes('Direct peer connection between devices failed') ? null : prev
          );
        } else if (connState === 'failed') {
          setMediaError(
            'Direct peer connection between devices failed. If participants are on different restricted networks, configure WEBRTC_TURN_URL / WEBRTC_ICE_SERVERS.'
          );
        }
      };

      return pc;
    },
    [socket]
  );

  // 4. Socket.IO Signaling Listeners with HD Opus Negotiation & Reconnect Support
  useEffect(() => {
    if (!socket) return;

    const closePeerEntry = (sid: string) => {
      const existing = peersRef.current.get(sid);
      if (existing) {
        try { existing.peerConnection.close(); } catch { /* ignore */ }
      }
      candidateQueueRef.current.delete(sid);
      makingOfferRef.current.delete(sid);
      ignoreOfferRef.current.delete(sid);
    };

    // A new user joined the video room
    const handleUserJoined = async ({ socketId, userId, username, firstName, lastName, role, peerInfo }: any) => {
      if (socketId === socket.id) return;

      playAudioChime('join');

      // Clean up any stale peer connections for the same socketId or reconnected userId
      closePeerEntry(socketId);
      const staleSocketIds: string[] = [];
      peersRef.current.forEach((p, sid) => {
        if (p.user?.id === userId && sid !== socketId) {
          closePeerEntry(sid);
          staleSocketIds.push(sid);
        }
      });

      const pc = createPeerConnection(socketId, { id: userId, username, firstName, lastName, role });

      setPeers((prev) => {
        const next = new Map(prev);
        staleSocketIds.forEach((sid) => next.delete(sid));
        next.set(socketId, {
          socketId,
          user: { id: userId, username, firstName, lastName, role },
          peerConnection: pc,
          isMicMuted: peerInfo?.isMicMuted ?? false,
          isCameraOff: peerInfo?.isCameraOff ?? false,
          isScreenSharing: peerInfo?.isScreenSharing ?? false,
        });
        return next;
      });

      // Synchronize our own current stream state to the joining peer
      socket.emit('video-stream-state', {
        roomId: room.id,
        isMicMuted: isMicMutedRef.current,
        isCameraOff: isCameraOffRef.current,
        isScreenSharing: isScreenSharingRef.current,
      });

      // Create and send WebRTC offer with Opus HD audio optimization
      try {
        makingOfferRef.current.set(socketId, true);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        const enhancedSdp = enhanceOpusSDP(offer.sdp || '');
        await pc.setLocalDescription({ type: 'offer', sdp: enhancedSdp });
        socket.emit('video-signal', {
          to: socketId,
          signal: { sdp: pc.localDescription },
          peerInfo: {
            isMicMuted: isMicMutedRef.current,
            isCameraOff: isCameraOffRef.current,
            isScreenSharing: isScreenSharingRef.current,
          },
        });
      } catch (err) {
        console.error('[WebRTC] Error creating offer:', err);
      } finally {
        makingOfferRef.current.set(socketId, false);
      }
    };

    // Incoming WebRTC signal (SDP or ICE) with Perfect Negotiation glare safety
    const handleSignal = async ({ from, signal, user, peerInfo }: any) => {
      let peer = peersRef.current.get(from);
      let pc: RTCPeerConnection;

      if (!peer) {
        pc = createPeerConnection(from, user);
        peer = {
          socketId: from,
          user,
          peerConnection: pc,
          isMicMuted: peerInfo?.isMicMuted ?? false,
          isCameraOff: peerInfo?.isCameraOff ?? false,
          isScreenSharing: peerInfo?.isScreenSharing ?? false,
        };
        setPeers((prev) => {
          const next = new Map(prev);
          next.set(from, peer!);
          return next;
        });
      } else {
        pc = peer.peerConnection;
        if (peerInfo) {
          setPeers((prev) => {
            const next = new Map(prev);
            const ex = next.get(from);
            if (ex) {
              next.set(from, {
                ...ex,
                isMicMuted: peerInfo.isMicMuted ?? ex.isMicMuted,
                isCameraOff: peerInfo.isCameraOff ?? ex.isCameraOff,
                isScreenSharing: peerInfo.isScreenSharing ?? ex.isScreenSharing,
              });
            }
            return next;
          });
        }
      }

      try {
        if (signal.sdp) {
          const offerCollision =
            signal.sdp.type === 'offer' &&
            (Boolean(makingOfferRef.current.get(from)) || pc.signalingState !== 'stable');
          const polite = Boolean(socket.id && socket.id < from);
          const ignoreOffer = !polite && offerCollision;
          ignoreOfferRef.current.set(from, ignoreOffer);
          if (ignoreOffer) {
            return;
          }

          if (offerCollision && pc.signalingState !== 'stable') {
            await pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit);
          }
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));

          // Drain queued ICE candidates
          const queued = candidateQueueRef.current.get(from) || [];
          for (const cand of queued) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(cand));
            } catch (e) {
              console.warn('[WebRTC] Error adding queued candidate:', e);
            }
          }
          candidateQueueRef.current.delete(from);

          if (signal.sdp.type === 'offer') {
            const answer = await pc.createAnswer();
            const enhancedSdp = enhanceOpusSDP(answer.sdp || '');
            await pc.setLocalDescription({ type: 'answer', sdp: enhancedSdp });
            socket.emit('video-signal', {
              to: from,
              signal: { sdp: pc.localDescription },
              peerInfo: {
                isMicMuted: isMicMutedRef.current,
                isCameraOff: isCameraOffRef.current,
                isScreenSharing: isScreenSharingRef.current,
              },
            });
          }
        } else if (signal.candidate) {
          if (ignoreOfferRef.current.get(from)) return;
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } else {
            const q = candidateQueueRef.current.get(from) || [];
            q.push(signal.candidate);
            candidateQueueRef.current.set(from, q);
          }
        }
      } catch (err) {
        console.error('[WebRTC] Error handling signal:', err);
      }
    };

    // Peer changed mute/camera/screen state
    const handlePeerStateChanged = ({ socketId, isMicMuted, isCameraOff, isScreenSharing }: any) => {
      setPeers((prev) => {
        const next = new Map(prev);
        const existing = next.get(socketId);
        if (existing) {
          next.set(socketId, {
            ...existing,
            isMicMuted: isMicMuted ?? existing.isMicMuted,
            isCameraOff: isCameraOff ?? existing.isCameraOff,
            isScreenSharing: isScreenSharing ?? existing.isScreenSharing,
          });
        }
        return next;
      });
    };

    // User left video room
    const handleUserLeft = ({ socketId }: any) => {
      const peer = peersRef.current.get(socketId);
      if (!peer) return;
      playAudioChime('leave');
      closePeerEntry(socketId);
      setPeers((prev) => {
        const next = new Map(prev);
        next.delete(socketId);
        return next;
      });
    };

    // Ensure joining happens even if Socket.IO connects or reconnects after component mount
    const handleSocketConnect = () => {
      emitVideoJoin();
    };

    if (socket.connected) {
      emitVideoJoin();
    }

    socket.on('connect', handleSocketConnect);
    socket.on('video-user-joined', handleUserJoined);
    socket.on('video-signal', handleSignal);
    socket.on('video-peer-state-changed', handlePeerStateChanged);
    socket.on('video-user-left', handleUserLeft);

    return () => {
      socket.off('connect', handleSocketConnect);
      socket.off('video-user-joined', handleUserJoined);
      socket.off('video-signal', handleSignal);
      socket.off('video-peer-state-changed', handlePeerStateChanged);
      socket.off('video-user-left', handleUserLeft);
    };
  }, [socket, createPeerConnection, room.id, emitVideoJoin]);

  // 5. Toggle Microphone
  const toggleMic = () => {
    if (localStream) {
      const newMuted = !isMicMuted;
      localStream.getAudioTracks().forEach((track) => {
        track.enabled = !newMuted;
      });
      setIsMicMuted(newMuted);
      socket?.emit('video-stream-state', {
        roomId: room.id,
        isMicMuted: newMuted,
        isCameraOff,
        isScreenSharing,
      });
    }
  };

  // 6. Camera Switcher (Browse connected webcams)
  const switchCamera = async (deviceId: string) => {
    setSelectedVideoDeviceId(deviceId);
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (newTrack) {
        if (localStream) {
          localStream.getVideoTracks().forEach((t) => {
            localStream.removeTrack(t);
            t.stop();
          });
          localStream.addTrack(newTrack);
          newTrack.enabled = !isCameraOff;
        } else {
          setLocalStream(newStream);
        }

        if (localVideoRef.current && localStream) {
          localVideoRef.current.srcObject = localStream;
          localVideoRef.current.play().catch(() => {});
        }

        if (!isScreenSharing) {
          peersRef.current.forEach(async (peer) => {
            try {
              const sender = findVideoSender(peer.peerConnection);
              if (sender) {
                await sender.replaceTrack(isCameraOff ? null : newTrack);
              }
            } catch (err) {}
          });
        }
      }
    } catch (err) {
      console.warn('[InAppVideo] Could not switch camera:', err);
    }
  };

  // 6b. Toggle Camera (with dynamic track acquisition if missing)
  const toggleCamera = async () => {
    if (!localStream) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: selectedVideoDeviceId ? { deviceId: { exact: selectedVideoDeviceId } } : true,
          audio: true,
        });
        setLocalStream(stream);
        setIsCameraOff(false);
        setMediaError(null);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }
        socket?.emit('video-stream-state', {
          roomId: room.id,
          isMicMuted,
          isCameraOff: false,
          isScreenSharing,
        });
      } catch (err: any) {
        setMediaError(err?.message || 'Could not acquire camera permissions.');
      }
      return;
    }

    const newOff = !isCameraOff;
    let videoTracks = localStream.getVideoTracks();

    // If turning camera ON and there are no live video tracks, request camera device
    if (!newOff && (videoTracks.length === 0 || videoTracks.every((t) => t.readyState === 'ended'))) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: selectedVideoDeviceId ? { deviceId: { exact: selectedVideoDeviceId } } : true,
        });
        const newTrack = camStream.getVideoTracks()[0];
        if (newTrack) {
          localStream.getVideoTracks().forEach((t) => {
            localStream.removeTrack(t);
            t.stop();
          });
          localStream.addTrack(newTrack);
          videoTracks = [newTrack];

          if (localVideoRef.current) {
            localVideoRef.current.srcObject = localStream;
            localVideoRef.current.play().catch(() => {});
          }

          if (!isScreenSharing) {
            peersRef.current.forEach(async (peer) => {
              try {
                const sender = findVideoSender(peer.peerConnection);
                if (sender) {
                  await sender.replaceTrack(newTrack);
                } else {
                  peer.peerConnection.addTrack(newTrack, localStream);
                }
              } catch (err) {}
            });
          }
        }
      } catch (err: any) {
        setMediaError(err?.message || 'Could not acquire camera device.');
        return;
      }
    }

    videoTracks.forEach((track) => {
      track.enabled = !newOff;
    });
    setIsCameraOff(newOff);

    // If not currently screen sharing, update the video sender for peers
    if (!isScreenSharing) {
      const liveTrack = localStream.getVideoTracks().find((t) => t.readyState === 'live');
      const trackToSend = newOff ? null : (liveTrack || null);
      peersRef.current.forEach(async (peer) => {
        try {
          const sender = findVideoSender(peer.peerConnection);
          if (sender) {
            await sender.replaceTrack(trackToSend);
          }
        } catch (e) {}
      });
    }

    socket?.emit('video-stream-state', {
      roomId: room.id,
      isMicMuted,
      isCameraOff: newOff,
      isScreenSharing,
    });
  };

  // 7. Native In-App Screen Sharing
  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      // Stop screen sharing and revert to camera
      if (screenStream) {
        screenStream.getTracks().forEach((t) => t.stop());
        setScreenStream(null);
      }
      setIsScreenSharing(false);

      const camTrack = (!isCameraOff && localStream) ? (localStream.getVideoTracks()[0] || null) : null;
      for (const peer of peersRef.current.values()) {
        try {
          const sender = findVideoSender(peer.peerConnection);
          if (sender) {
            await sender.replaceTrack(camTrack);
          }
        } catch (err) {
          console.warn('[ScreenShare] Error reverting track to camera:', err);
        }
      }

      socket?.emit('video-stream-state', {
        roomId: room.id,
        isMicMuted,
        isCameraOff,
        isScreenSharing: false,
      });
    } else {
      // Start native in-app display capture
      try {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          setMediaError('Screen sharing is not supported in this browser context (requires HTTPS or modern browser).');
          return;
        }

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              frameRate: { ideal: 30, max: 30 },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch (err1: any) {
          if (err1.name === 'NotAllowedError') {
            setScreenNotice('Screen sharing prompt was dismissed. Click "Share Screen" again whenever you are ready.');
            if (screenNoticeTimerRef.current) clearTimeout(screenNoticeTimerRef.current);
            screenNoticeTimerRef.current = setTimeout(() => setScreenNotice(null), 5000);
            return;
          }
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        }

        const screenTrack = stream.getVideoTracks()[0];
        if (!screenTrack) {
          throw new Error('No video track available from screen capture.');
        }

        setScreenStream(stream);
        setIsScreenSharing(true);
        setScreenNotice(null);

        // Replace track for all active peer connections, or add and renegotiate
        for (const peer of peersRef.current.values()) {
          try {
            const sender = findVideoSender(peer.peerConnection);
            if (sender) {
              await sender.replaceTrack(screenTrack);
            } else {
              peer.peerConnection.addTrack(screenTrack, stream);
              const offer = await peer.peerConnection.createOffer({
                offerToReceiveAudio: true,
                offerToReceiveVideo: true,
              });
              const enhancedSdp = enhanceOpusSDP(offer.sdp || '');
              await peer.peerConnection.setLocalDescription({ type: 'offer', sdp: enhancedSdp });
              socket?.emit('video-signal', {
                to: peer.socketId,
                signal: { sdp: peer.peerConnection.localDescription },
                peerInfo: { isMicMuted, isCameraOff, isScreenSharing: true },
              });
            }
          } catch (err) {
            console.warn('[ScreenShare] Error sending screen track to peer:', peer.socketId, err);
          }
        }

        screenTrack.onended = () => {
          setIsScreenSharing(false);
          setScreenStream(null);
          const camTrack = (!isCameraOff && localStream) ? (localStream.getVideoTracks()[0] || null) : null;
          for (const peer of peersRef.current.values()) {
            try {
              const sender = findVideoSender(peer.peerConnection);
              if (sender) {
                sender.replaceTrack(camTrack).catch(() => {});
              }
            } catch (e) {}
          }
          socket?.emit('video-stream-state', {
            roomId: room.id,
            isMicMuted,
            isCameraOff,
            isScreenSharing: false,
          });
        };

        socket?.emit('video-stream-state', {
          roomId: room.id,
          isMicMuted,
          isCameraOff,
          isScreenSharing: true,
        });
      } catch (err: any) {
        if (err.name === 'NotAllowedError') {
          setScreenNotice('Screen sharing was cancelled.');
          if (screenNoticeTimerRef.current) clearTimeout(screenNoticeTimerRef.current);
          screenNoticeTimerRef.current = setTimeout(() => setScreenNotice(null), 5000);
        } else {
          console.warn('[InAppVideo] Screen share error:', err);
          setMediaError('Could not start screen sharing: ' + (err.message || 'Permission denied'));
        }
      }
    }
  };

  // 8. Toggle Fullscreen
  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const peerList = Array.from(peers.values());
  const hasActiveScreenShare = isScreenSharing || peerList.some((p) => p.isScreenSharing);

  return (
    <div ref={containerRef} className={styles.inAppConferenceContainer}>
      {/* Top Conference Action Bar */}
      <div className={styles.inAppConferenceHeader}>
        <div className={styles.inAppConferenceTitleGroup}>
          <span className={styles.inAppConferenceLiveDot} />
          <div>
            <h4 className={styles.inAppConferenceTitle}>
              {room.name || 'Help Desk Video Conference'}
            </h4>
            <div className={styles.inAppConferenceMeta}>
              <span className={styles.inAppHdAudioBadge} style={{ background: '#fce7f3', color: '#be185d', borderColor: '#fbcfe8' }}>
                🗓️ Session: Today ({new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })})
              </span>
              <span className={styles.metaDivider}>•</span>
              <span className={styles.inAppHdAudioBadge}>🎙️ HD Audio ON</span>
              <span className={styles.metaDivider}>•</span>
              <span>🔒 Encrypted WebRTC</span>
              <span className={styles.metaDivider}>•</span>
              <span>{peerList.length + 1} Participant{peerList.length !== 0 ? 's' : ''}</span>
              {hasActiveScreenShare && (
                <>
                  <span className={styles.metaDivider}>•</span>
                  <span style={{ color: '#38bdf8', fontWeight: 600 }}>🖥️ Screen Presentation Active</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className={styles.inAppConferenceHeaderActions}>
          {onStartNewVideoConference && (
            <button
              type="button"
              className={styles.inAppSwitchChatBtn}
              style={{
                background: 'linear-gradient(135deg, #7c3aed 0%, #db2777 100%)',
                color: '#ffffff',
                border: 'none',
                fontWeight: 700,
              }}
              onClick={onStartNewVideoConference}
              title="Create a new video conference chat session with custom date (default today)"
            >
              <span>📹</span>
              <span className={styles.inAppBtnLabelLong}>+ New Video Call</span>
              <span className={styles.inAppBtnLabelShort}>+ Call</span>
            </button>
          )}

          <button
            type="button"
            className={styles.inAppSwitchChatBtn}
            onClick={onSwitchToChat}
            title="Switch back to Text Chat conversation"
          >
            <span>💬</span>
            <span className={styles.inAppBtnLabelLong}>View Chat</span>
            <span className={styles.inAppBtnLabelShort}>Chat</span>
          </button>

          {onOpenInviteModal && (
            <button
              type="button"
              className={styles.inAppInviteBtn}
              onClick={onOpenInviteModal}
              title="Schedule event time and invite registered users"
            >
              <span>🗓️</span>
              <span className={styles.inAppBtnLabelLong}>+ Invite</span>
              <span className={styles.inAppBtnLabelShort}>Invite</span>
            </button>
          )}

          {onToggleWholePageMode && (
            <button
              type="button"
              className={`${styles.inAppFullscreenBtn} ${isWholePageMode ? styles.inAppFullscreenBtnActive : ''}`}
              onClick={onToggleWholePageMode}
              title={
                isWholePageMode
                  ? 'Exit whole page view (restore standard page)'
                  : 'Expand conference and screen share to whole page'
              }
            >
              <span className={styles.inAppBtnLabelLong}>
                {isWholePageMode ? '⊡ Normal Page' : '⛶ Whole Page'}
              </span>
              <span className={styles.inAppBtnLabelShort}>
                {isWholePageMode ? '⊡ Normal' : '⛶ Page'}
              </span>
            </button>
          )}

          <button
            type="button"
            className={styles.inAppFullscreenBtn}
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Expand Fullscreen'}
          >
            <span className={styles.inAppBtnLabelLong}>
              {isFullscreen ? '⤦ Exit Full' : '⛶ Fullscreen'}
            </span>
            <span className={styles.inAppBtnLabelShort}>
              {isFullscreen ? '⤦ Exit' : '⛶ Full'}
            </span>
          </button>
        </div>
      </div>

      {screenNotice && (
        <div className={styles.inAppScreenNotice}>
          <span>ℹ️ {screenNotice}</span>
          <button
            type="button"
            className={styles.inAppDismissNoticeBtn}
            onClick={() => setScreenNotice(null)}
          >
            ✕
          </button>
        </div>
      )}

      {mediaError && (
        <div className={styles.inAppMediaWarning}>
          <span>⚠️ {mediaError} You can still participate in audio/chat and view others' shared screens.</span>
          <button
            type="button"
            onClick={toggleCamera}
            style={{
              marginLeft: '12px',
              padding: '4px 10px',
              background: '#2563eb',
              color: '#ffffff',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.78rem',
            }}
          >
            🔄 Retry Camera
          </button>
        </div>
      )}

      {/* Main Video Stage Area */}
      <div className={`${styles.inAppVideoStage} ${hasActiveScreenShare ? styles.inAppVideoStagePresentation : ''}`}>
        {/* Screen Share Stage */}
        {isScreenSharing && screenStream && (
          <div className={styles.inAppScreenStageCard}>
            <div className={styles.inAppScreenBadge}>
              🖥️ You are sharing your screen
            </div>
            {onToggleWholePageMode && (
              <div className={styles.inAppScreenActions}>
                <button
                  type="button"
                  className={styles.inAppScreenExpandBtn}
                  onClick={onToggleWholePageMode}
                  title={isWholePageMode ? 'Restore standard page view' : 'Maximize screen share to whole page'}
                >
                  {isWholePageMode ? '⊡ Standard View' : '⛶ Whole Page Stage'}
                </button>
              </div>
            )}
            <video
              ref={(el) => {
                if (el && el.srcObject !== screenStream) {
                  el.srcObject = screenStream;
                }
              }}
              autoPlay
              playsInline
              muted
              className={styles.inAppScreenVideo}
            />
          </div>
        )}

        {/* Remote Peers Sharing Screen */}
        {peerList
          .filter((p) => p.isScreenSharing && p.remoteStream)
          .map((p) => (
            <div key={`screen-${p.socketId}`} className={styles.inAppScreenStageCard}>
              <div className={styles.inAppScreenBadge}>
                🖥️ {p.user.firstName || p.user.username} {p.user.lastName || ''} is sharing screen
              </div>
              {onToggleWholePageMode && (
                <div className={styles.inAppScreenActions}>
                  <button
                    type="button"
                    className={styles.inAppScreenExpandBtn}
                    onClick={onToggleWholePageMode}
                    title={isWholePageMode ? 'Restore standard page view' : 'Maximize screen share to whole page'}
                  >
                    {isWholePageMode ? '⊡ Standard View' : '⛶ Whole Page Stage'}
                  </button>
                </div>
              )}
              <video
                autoPlay
                playsInline
                muted
                ref={(el) => {
                  if (el && el.srcObject !== p.remoteStream) {
                    el.srcObject = p.remoteStream!;
                    el.play().catch((e) => console.warn('[InAppVideo] Remote screen video play error:', e));
                  }
                }}
                className={styles.inAppScreenVideo}
              />
            </div>
          ))}

        {/* Participants Video Tiles Grid */}
        <div className={`${styles.inAppVideoGrid} ${hasActiveScreenShare ? styles.inAppVideoGridStrip : ''}`}>
          {/* Local User Tile */}
          <div className={`${styles.inAppParticipantCard} ${isCameraOff ? styles.inAppParticipantCardOff : ''} ${isLocalSpeaking ? styles.inAppParticipantCardSpeaking : ''}`}>
            {isScreenSharing ? (
              <div className={styles.inAppAvatarPlaceholder}>
                <div
                  className={styles.inAppAvatar}
                  style={{ background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)' }}
                >
                  🖥️
                </div>
                <span style={{ fontSize: '0.82rem', color: '#38bdf8', marginTop: '6px', fontWeight: 600 }}>
                  Sharing Screen
                </span>
              </div>
            ) : !isCameraOff && localStream && localStream.getVideoTracks().some((t) => t.readyState !== 'ended') ? (
              <video
                ref={(el) => {
                  (localVideoRef as any).current = el;
                  if (el && localStream && el.srcObject !== localStream) {
                    el.srcObject = localStream;
                    el.play().catch(() => {});
                  }
                }}
                autoPlay
                playsInline
                muted
                className={styles.inAppParticipantVideo}
              />
            ) : (
              <div className={styles.inAppAvatarPlaceholder}>
                <div
                  className={styles.inAppAvatar}
                  style={{ background: getAvatarGradient(`${currentUser?.first_name || currentUser?.username || 'User'}`) }}
                >
                  {(currentUser?.first_name?.[0] || currentUser?.username?.[0] || 'U').toUpperCase()}
                </div>
                <span style={{ fontSize: '0.82rem', color: '#94a3b8', marginTop: '6px' }}>
                  Camera is Off
                </span>
              </div>
            )}

            {/* Tile Footer Tag */}
            <div className={styles.inAppTileFooter}>
              <div className={styles.inAppTileUser}>
                <span>You ({currentUser?.first_name || currentUser?.username || 'You'})</span>
                {isMicMuted ? (
                  <span className={styles.inAppMuteBadge}>🔇 Muted</span>
                ) : (
                  <span className={`${styles.inAppAudioLivePulse} ${isLocalSpeaking ? styles.inAppAudioSpeakingPulse : ''}`} title={isLocalSpeaking ? 'Speaking...' : 'Microphone Ready'} />
                )}
              </div>
              <span
                className={styles.inAppRoleBadge}
                style={{
                  background: getRoleColor(currentUser?.role || currentUser?.role_name).bg,
                  color: getRoleColor(currentUser?.role || currentUser?.role_name).text,
                  borderColor: getRoleColor(currentUser?.role || currentUser?.role_name).border,
                }}
              >
                {currentUser?.role || currentUser?.role_name || 'User'}
              </span>
            </div>
          </div>

          {/* Remote Peers Tiles */}
          {peerList.map((peer) => {
            const roleStyle = getRoleColor(peer.user.role);
            const isPeerSpeaking = speakingPeers.has(peer.socketId);
            return (
              <div
                key={peer.socketId}
                className={`${styles.inAppParticipantCard} ${peer.isCameraOff ? styles.inAppParticipantCardOff : ''} ${isPeerSpeaking ? styles.inAppParticipantCardSpeaking : ''}`}
              >
                {peer.isScreenSharing ? (
                  <div className={styles.inAppAvatarPlaceholder}>
                    <div
                      className={styles.inAppAvatar}
                      style={{ background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)' }}
                    >
                      🖥️
                    </div>
                    <span style={{ fontSize: '0.82rem', color: '#38bdf8', marginTop: '6px', fontWeight: 600 }}>
                      Presenting Screen
                    </span>
                  </div>
                ) : !peer.isCameraOff && peer.remoteStream && peer.remoteStream.getVideoTracks().length > 0 ? (
                  <video
                    autoPlay
                    playsInline
                    ref={(el) => {
                      if (el && el.srcObject !== peer.remoteStream) {
                        el.srcObject = peer.remoteStream!;
                        el.play().catch(() => {});
                      }
                    }}
                    className={styles.inAppParticipantVideo}
                  />
                ) : (
                  <div className={styles.inAppAvatarPlaceholder}>
                    <div
                      className={styles.inAppAvatar}
                      style={{ background: getAvatarGradient(`${peer.user.firstName || peer.user.username}`) }}
                    >
                      {(peer.user.firstName?.[0] || peer.user.username?.[0] || 'U').toUpperCase()}
                    </div>
                    <span style={{ fontSize: '0.82rem', color: '#94a3b8', marginTop: '6px' }}>
                      Camera Off
                    </span>
                  </div>
                )}

                <div className={styles.inAppTileFooter}>
                  <div className={styles.inAppTileUser}>
                    <span>{peer.user.firstName || peer.user.username} {peer.user.lastName || ''}</span>
                    {peer.isMicMuted ? (
                      <span className={styles.inAppMuteBadge}>🔇 Muted</span>
                    ) : (
                      <span className={`${styles.inAppAudioLivePulse} ${isPeerSpeaking ? styles.inAppAudioSpeakingPulse : ''}`} title={isPeerSpeaking ? 'Speaking...' : 'Audio Online'} />
                    )}
                  </div>
                  <span
                    className={styles.inAppRoleBadge}
                    style={{
                      background: roleStyle.bg,
                      color: roleStyle.text,
                      borderColor: roleStyle.border,
                    }}
                  >
                    {peer.user.role}
                  </span>
                </div>
              </div>
            );
          })}

          {peerList.length === 0 && (
            <div className={styles.inAppWaitingNotice}>
              <div style={{ fontSize: '1.8rem', marginBottom: '6px' }}>⏳</div>
              <h5 style={{ margin: '0 0 4px 0', color: '#ffffff' }}>Waiting for other members to join</h5>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8' }}>
                Other registered participants can click "Video Conference" to join this call inside DMS.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Dedicated Persistent Audio Outputs for All Connected Remote Peers (Guarantees uninterrupted audio regardless of camera status) */}
      {peerList.map((peer) => {
        if (!peer.remoteStream) return null;
        return (
          <audio
            key={`audio-stream-${peer.socketId}`}
            autoPlay
            playsInline
            ref={(el) => {
              if (el && peer.remoteStream && el.srcObject !== peer.remoteStream) {
                el.srcObject = peer.remoteStream;
                el.play().catch((err) => {
                  console.warn('[InAppVideo] Remote peer audio autoplay deferred:', err);
                });
              }
            }}
            style={{ display: 'none' }}
          />
        );
      })}

      {/* Floating Bottom Control Bar */}
      <div className={styles.inAppControlBar}>
        <button
          type="button"
          onClick={toggleMic}
          className={`${styles.inAppControlBtn} ${isMicMuted ? styles.inAppControlBtnOff : ''}`}
          title={isMicMuted ? 'Unmute Microphone' : 'Mute Microphone'}
        >
          <span className={styles.inAppControlIcon}>{isMicMuted ? '🔇' : '🎙️'}</span>
          <span className={styles.inAppControlLabel}>{isMicMuted ? 'Unmute' : 'Mute'}</span>
        </button>

        <button
          type="button"
          onClick={toggleCamera}
          className={`${styles.inAppControlBtn} ${isCameraOff ? styles.inAppControlBtnOff : ''}`}
          title={isCameraOff ? 'Turn Camera On' : 'Turn Camera Off'}
        >
          <span className={styles.inAppControlIcon}>{isCameraOff ? '🚫' : '📹'}</span>
          <span className={styles.inAppControlLabel}>{isCameraOff ? 'Start Video' : 'Stop Video'}</span>
        </button>

        {videoDevices.length > 1 && (
          <select
            value={selectedVideoDeviceId}
            onChange={(e) => switchCamera(e.target.value)}
            style={{
              background: '#1e293b',
              color: '#f8fafc',
              border: '1px solid rgba(255,255,255,0.18)',
              borderRadius: '8px',
              padding: '6px 10px',
              fontSize: '0.78rem',
              outline: 'none',
              cursor: 'pointer',
              maxWidth: '140px',
            }}
            title="Browse and select active camera"
          >
            {videoDevices.map((dev, idx) => (
              <option key={dev.deviceId || idx} value={dev.deviceId}>
                📷 {dev.label || `Camera ${idx + 1}`}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={toggleScreenShare}
          className={`${styles.inAppControlBtn} ${isScreenSharing ? styles.inAppControlBtnActiveShare : ''}`}
          title={isScreenSharing ? 'Stop Screen Sharing' : 'Share Your Screen (Window or Tab)'}
        >
          <span className={styles.inAppControlIcon}>🖥️</span>
          <span className={styles.inAppControlLabel}>{isScreenSharing ? 'Stop Share' : 'Share Screen'}</span>
        </button>

        {onOpenInviteModal && (
          <button
            type="button"
            onClick={onOpenInviteModal}
            className={styles.inAppControlBtn}
            title="Schedule Event Time & Invite Registered Users"
          >
            <span className={styles.inAppControlIcon}>🗓️</span>
            <span className={styles.inAppControlLabel}>Invite & Time</span>
          </button>
        )}

        {onStartNewVideoConference && (
          <button
            type="button"
            onClick={onStartNewVideoConference}
            className={styles.inAppControlBtn}
            title="Create or schedule a new video conference chat (default today)"
          >
            <span className={styles.inAppControlIcon}>📹</span>
            <span className={styles.inAppControlLabel}>New Call</span>
          </button>
        )}

        <button
          type="button"
          onClick={onSwitchToChat}
          className={styles.inAppControlBtn}
          title="Open Text Chat panel"
        >
          <span className={styles.inAppControlIcon}>💬</span>
          <span className={styles.inAppControlLabel}>Text Chat</span>
        </button>

        <button
          type="button"
          onClick={onLeave}
          className={styles.inAppEndCallBtn}
          title="Leave Video Call"
        >
          <span className={styles.inAppControlIcon}>📞</span>
          <span className={styles.inAppControlLabel}>Leave Call</span>
        </button>
      </div>
    </div>
  );
};

export default InAppVideoConference;
