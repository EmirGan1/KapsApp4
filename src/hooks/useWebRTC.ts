import { tuneConnection } from "../utils/rtcAdaptation";
import { useState, useRef, useEffect, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { 
  ICE_SERVERS, 
  AUDIO_CONSTRAINTS, 
  CAMERA_CONSTRAINTS,
  getVideoConstraints, 
  getVideoConstraintsForResolution,
  getAudioTrackConstraints,
  getScreenShareProfile,
  type ScreenShareFps,
  applySenderBitrateLimit, 
  tuneSdpForAudioOpus,
  checkCanScreenShare,
  isMobileBrowser,
  isMobileOrTablet,
  requestScreenStream,
  CameraResolutionMode,
  NoiseSuppressionMode,
  AudioOutputMode
} from '../utils/webrtcConfig';

interface UseWebRTCOptions {
  socket: Socket | null;
  currentUserId: number;
  roomId?: string;
  participantCount?: number;
}

export function useWebRTC({
  socket,
  currentUserId,
  roomId,
  participantCount = 1
}: UseWebRTCOptions) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Map<string, MediaStream>>(new Map());
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isScreenAudioEnabled, setIsScreenAudioEnabled] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [isSpeakingLocal, setIsSpeakingLocal] = useState(false);
  const [mediaPermissionError, setMediaPermissionError] = useState<string | null>(null);
  const [isScreenSharePaused, setIsScreenSharePaused] = useState(false);
  const [screenShareNotice, setScreenShareNotice] = useState<string | null>(null);

  // Per-User Volume Control (0% to 200%, default 100%)
  const [userVolumes, setUserVolumes] = useState<Record<number, number>>(() => {
    try {
      const saved = localStorage.getItem('kapsapp_voice_user_volumes');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const userVolumesRef = useRef<Record<number, number>>(userVolumes);
  useEffect(() => { userVolumesRef.current = userVolumes; }, [userVolumes]);
  const remoteGainNodesRef = useRef<Map<string, GainNode>>(new Map());
  const remoteUserIdRef = useRef<Map<string, number>>(new Map());
  const remoteScreenTrackIdsRef = useRef<Map<string, string>>(new Map());

  const setParticipantVolume = useCallback((userId: number, socketId: string, volume: number) => {
    const clamped = Math.max(0, Math.min(200, volume));
    setUserVolumes((prev) => {
      const next = { ...prev, [userId]: clamped };
      try {
        localStorage.setItem('kapsapp_voice_user_volumes', JSON.stringify(next));
      } catch {}
      return next;
    });

    const gainNode = remoteGainNodesRef.current.get(socketId);
    const audioEl = remoteAudioElementsRef.current.get(socketId);
    if (gainNode && audioContextRef.current && audioContextRef.current.state !== 'closed') {
      try {
        gainNode.gain.setValueAtTime(clamped / 100, audioContextRef.current.currentTime);
      } catch (e) {}
    }
    if (audioEl) {
      audioEl.volume = Math.max(0, Math.min(1, clamped / 100));
    }
  }, []);

  // Autoplay Audio Unlocker: Ensure audio is never blocked by browser autoplay policies
  useEffect(() => {
    const unlockAudio = () => {
      if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
        audioContextRef.current.resume().catch(() => {});
      }
      remoteAudioElementsRef.current.forEach((el) => {
        if (el.paused) {
          el.play().catch(() => {});
        }
      });
    };
    window.addEventListener('click', unlockAudio, { passive: true });
    window.addEventListener('touchstart', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('click', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
    };
  }, []);

  // Audio Output Mode: Speakerphone vs Earpiece (Mobile-friendly)
  const [audioOutputMode, setAudioOutputMode] = useState<AudioOutputMode>(() => {
    return 'speaker';
  });

  const toggleAudioOutputMode = useCallback(async () => {
    const next = audioOutputModeRef.current === 'speaker' ? 'earpiece' : 'speaker';
    const audio = [...remoteAudioElementsRef.current.values()];
    const devices = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []);
    const outputs = devices?.filter(device => device.kind === 'audiooutput') || [];
    const target = next === 'earpiece'
      ? outputs.find(device => /earpiece|receiver|ahize/i.test(device.label))
      : outputs.find(device => /speaker|hoparlör/i.test(device.label)) || outputs.find(device => device.deviceId === 'default');
    if (!target || audio.length === 0 || audio.some(element => typeof element.setSinkId !== 'function')) {
      alert('Bu tarayıcı ahize/hoparlör seçimini desteklemiyor. Ses çıkışını telefonun sistem ayarlarından değiştirin.');
      return;
    }
    try {
      await Promise.all(audio.map(element => element.setSinkId(target.deviceId)));
      audioOutputModeRef.current = next;
      setAudioOutputMode(next);
    } catch {
      alert('Ses çıkışı değiştirilemedi. Cihazın ses ayarlarını kontrol edin.');
    }
  }, []);

  // Camera Facing Mode ('user' vs 'environment') and Zoom States
  const [cameraFacingMode, setCameraFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraZoom, setCameraZoomState] = useState<number>(1);
  const [cameraZoomRange, setCameraZoomRange] = useState<{ min: number; max: number; step: number }>({ min: 1, max: 1, step: 0.1 });
  const cameraFacingModeRef = useRef(cameraFacingMode);
  useEffect(() => { cameraFacingModeRef.current = cameraFacingMode; }, [cameraFacingMode]);

  const cameraSwitchBusyRef = useRef(false);
  const toggleCameraFacingMode = useCallback(async () => {
    if (cameraSwitchBusyRef.current) return;
    cameraSwitchBusyRef.current = true;
    const nextMode = cameraFacingModeRef.current === 'user' ? 'environment' : 'user';
    if (isVideoOffRef.current || isScreenSharingRef.current) {
      setCameraFacingMode(nextMode);
      cameraFacingModeRef.current = nextMode;
      cameraSwitchBusyRef.current = false;
      return;
    }

    if (!isVideoOffRef.current && !isScreenSharingRef.current) {
      try {
        const baseVConstraints = getVideoConstraintsForResolution(resolutionRef.current, participantCountRef.current);
        const oldTrack = originalCameraTrackRef.current;
        oldTrack?.stop();
        if (oldTrack) localStreamRef.current?.removeTrack(oldTrack);
        originalCameraTrackRef.current = null;
        let freshStream: MediaStream;
        try {
          freshStream = await navigator.mediaDevices.getUserMedia({
            video: { ...baseVConstraints, facingMode: { exact: nextMode } }
          });
        } catch {
          freshStream = await navigator.mediaDevices.getUserMedia({
            video: { ...baseVConstraints, facingMode: nextMode }
          });
        }
        const freshTrack = freshStream.getVideoTracks()[0];
        if (freshTrack) {
          const facing = freshTrack.getSettings().facingMode;
          const actualMode = facing === 'user' || facing === 'environment' ? facing : nextMode;
          setCameraFacingMode(actualMode);
          cameraFacingModeRef.current = actualMode;
          originalCameraTrackRef.current = freshTrack;

          try {
            const caps: any = freshTrack.getCapabilities?.() || {};
            if (caps.zoom) {
              setCameraZoomRange({
                min: caps.zoom.min || 1,
                max: caps.zoom.max || 5,
                step: caps.zoom.step || 0.1
              });
              setCameraZoomState(caps.zoom.min || 1);
            }
          } catch (e) {}

          if (localStreamRef.current) {
            const oldVTracks = localStreamRef.current.getVideoTracks();
            oldVTracks.forEach((t) => localStreamRef.current?.removeTrack(t));
            localStreamRef.current.addTrack(freshTrack);
            setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
          }

          for (const [, pc] of peerConnectionsRef.current.entries()) {
            const senders = pc.getSenders();
            const videoSender = cameraSendersRef.current.get([...peerConnectionsRef.current].find(([, connection]) => connection === pc)?.[0] || '');
            if (videoSender) {
              await videoSender.replaceTrack(freshTrack).catch(() => {});
            }
          }
        }
      } catch (err) {
        console.warn('[WebRTC] Toggle camera facing mode error:', err);
        setIsVideoOff(true);
        isVideoOffRef.current = true;
        if (localStreamRef.current) setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        socket?.emit('voice_update_status', { roomId: roomIdRef.current, isVideoOff: true });
      } finally { cameraSwitchBusyRef.current = false; }
    }
  }, [socket]);

  const setCameraZoom = useCallback(async (zoomVal: number) => {
    setCameraZoomState(zoomVal);
    const track = originalCameraTrackRef.current;
    if (track && 'applyConstraints' in track) {
      try {
        await (track as any).applyConstraints({
          advanced: [{ zoom: zoomVal }]
        });
      } catch (err) {
        console.debug('[WebRTC] Apply zoom constraint failed:', err);
      }
    }
  }, []);

  // WebSocket Heartbeat Ping (every 25s) to prevent proxy/Nginx timeout drops
  useEffect(() => {
    if (!socket || !roomId) return;
    const interval = setInterval(() => {
      socket.emit('voice_ping', { roomId, timestamp: Date.now() });
    }, 25000);
    return () => clearInterval(interval);
  }, [socket, roomId]);

  // Resolution and Noise Suppression State
  const [resolution, setResolution] = useState<CameraResolutionMode>(() => {
    return (localStorage.getItem('kapsapp_camera_resolution') as CameraResolutionMode) || 'auto';
  });
  const [noiseSuppressionLevel, setNoiseSuppressionLevel] = useState<NoiseSuppressionMode>(() => {
    return (localStorage.getItem('kapsapp_noise_suppression') as NoiseSuppressionMode) || 'high';
  });

  const isScreenShareSupported = checkCanScreenShare();

  // References
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const originalCameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const originalMicTrackRef = useRef<MediaStreamTrack | null>(null);
  const filteredAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const audioFilterNodesRef = useRef<{
    source: MediaStreamAudioSourceNode;
    highPass?: BiquadFilterNode;
    notch50?: BiquadFilterNode;
    notch60?: BiquadFilterNode;
    speechEQ?: BiquadFilterNode;
    lowPass?: BiquadFilterNode;
    compressor?: DynamicsCompressorNode;
    gainNode?: GainNode;
    masterGainNode: GainNode;
    analyser?: AnalyserNode;
    dest: MediaStreamAudioDestinationNode;
    interval?: any;
  } | null>(null);
  const mixedAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const cameraSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const screenMixCleanupRef = useRef<(() => void) | null>(null);
  const remoteScreenIdsRef = useRef<Map<string, string>>(new Map());
  const screenSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const pendingCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const remoteAudioElementsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const speakingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const wakeLockRef = useRef<any>(null);
  const silentAudioElRef = useRef<HTMLAudioElement | null>(null);
  const silentKeepAliveOscRef = useRef<any>(null);

  // Best-effort playback hints. PWA background capture still follows OS policy;
  // an ended display track must be reacquired through a new user gesture.
  const startBackgroundKeepAlive = useCallback(() => {
    try {
      if (!silentAudioElRef.current && typeof window !== 'undefined') {
        const audio = new Audio();
        // 1-second silent WAV base64
        audio.src = 'data:audio/wav;base64,UklGRjIAAABXQVZFZm10IBIAAAABAAEAQB8AAEAfAAABAAgAAABmYWN0BAAAAAAAAABkYXRhAAAAAA==';
        audio.loop = true;
        audio.volume = 0.01;
        (audio as any).playsInline = true;
        silentAudioElRef.current = audio;
      }
      silentAudioElRef.current?.play().catch(() => {});

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
          audioContextRef.current = new AudioCtx();
        }
        if (audioContextRef.current.state === 'suspended') {
          audioContextRef.current.resume().catch(() => {});
        }
        if (!silentKeepAliveOscRef.current && audioContextRef.current) {
          const osc = audioContextRef.current.createOscillator();
          const gain = audioContextRef.current.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(20, audioContextRef.current.currentTime);
          gain.gain.setValueAtTime(0.0001, audioContextRef.current.currentTime);
          osc.connect(gain);
          gain.connect(audioContextRef.current.destination);
          osc.start();
          silentKeepAliveOscRef.current = osc;
        }
      }
      console.log('[WebRTC] Arka plan ekran yayını koruma döngüsü (iOS/Mobile Keep-Alive) aktif edildi.');
    } catch (err) {
      console.debug('[WebRTC] Background keep-alive notice:', err);
    }
  }, []);

  const stopBackgroundKeepAlive = useCallback(() => {
    if (silentAudioElRef.current) {
      try {
        silentAudioElRef.current.pause();
      } catch (e) {}
    }
    if (silentKeepAliveOscRef.current) {
      try {
        silentKeepAliveOscRef.current.stop();
        silentKeepAliveOscRef.current.disconnect();
      } catch (e) {}
      silentKeepAliveOscRef.current = null;
    }
    console.log('[WebRTC] Arka plan koruma döngüsü sonlandırıldı.');
  }, []);

  // Screen WakeLock API to keep iOS/Android alive and prevent sleep during screen sharing
  const requestWakeLock = useCallback(async () => {
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator && (navigator as any).wakeLock?.request) {
        wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
        wakeLockRef.current.addEventListener('release', () => {
          console.log('[WebRTC] Screen WakeLock serbest bırakıldı');
        });
        console.log('[WebRTC] Screen WakeLock aktif edildi (iOS/Android uyku koruması)');
      }
    } catch (err) {
      console.debug('[WebRTC] WakeLock kısıtlandı veya desteklenmiyor:', err);
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    if (wakeLockRef.current) {
      try {
        wakeLockRef.current.release().catch(() => {});
      } catch (e) {}
      wakeLockRef.current = null;
    }
  }, []);

  // State refs to access latest values in async callbacks
  const isMutedRef = useRef(isMuted);
  const isVideoOffRef = useRef(isVideoOff);
  const isScreenSharingRef = useRef(isScreenSharing);
  const isDeafenedRef = useRef(isDeafened);
  const roomIdRef = useRef(roomId);
  const participantCountRef = useRef(participantCount);
  const resolutionRef = useRef<CameraResolutionMode>(resolution);
  const noiseSuppressionLevelRef = useRef<NoiseSuppressionMode>(noiseSuppressionLevel);
  const audioOutputModeRef = useRef<AudioOutputMode>(audioOutputMode);

  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);
  useEffect(() => { isVideoOffRef.current = isVideoOff; }, [isVideoOff]);
  useEffect(() => { isScreenSharingRef.current = isScreenSharing; }, [isScreenSharing]);
  useEffect(() => { isDeafenedRef.current = isDeafened; }, [isDeafened]);
  useEffect(() => { roomIdRef.current = roomId; }, [roomId]);
  useEffect(() => { participantCountRef.current = participantCount; }, [participantCount]);
  useEffect(() => { resolutionRef.current = resolution; }, [resolution]);
  useEffect(() => { noiseSuppressionLevelRef.current = noiseSuppressionLevel; }, [noiseSuppressionLevel]);
  useEffect(() => { audioOutputModeRef.current = audioOutputMode; }, [audioOutputMode]);

  // Web Audio AI Noise Filtering Pipeline with Master Make-up Gain & Natural Gate
  const cleanupAudioFilterPipeline = useCallback(() => {
    if (audioFilterNodesRef.current) {
      try {
        if (audioFilterNodesRef.current.interval) {
          clearInterval(audioFilterNodesRef.current.interval);
        }
        audioFilterNodesRef.current.source.disconnect();
        audioFilterNodesRef.current.highPass?.disconnect();
        audioFilterNodesRef.current.notch50?.disconnect();
        audioFilterNodesRef.current.notch60?.disconnect();
        audioFilterNodesRef.current.speechEQ?.disconnect();
        audioFilterNodesRef.current.lowPass?.disconnect();
        audioFilterNodesRef.current.compressor?.disconnect();
        audioFilterNodesRef.current.gainNode?.disconnect();
        audioFilterNodesRef.current.masterGainNode?.disconnect();
        audioFilterNodesRef.current.analyser?.disconnect();
      } catch (e) {}
      audioFilterNodesRef.current = null;
    }
    if (filteredAudioTrackRef.current) {
      try {
        filteredAudioTrackRef.current.stop();
      } catch (e) {}
      filteredAudioTrackRef.current = null;
    }
  }, []);

  const createAudioFilterPipeline = useCallback((micTrack: MediaStreamTrack): MediaStreamTrack => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      // Native echo cancellation/noise suppression keeps mobile capture independent
      // of AudioContext, which the OS may suspend when the app is backgrounded.
      if (!AudioCtx || isMobileOrTablet()) return micTrack;

      if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
        audioContextRef.current = new AudioCtx({ sampleRate: 48000 });
      }
      const ctx = audioContextRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      cleanupAudioFilterPipeline();

      const mediaStream = new MediaStream([micTrack]);
      const source = ctx.createMediaStreamSource(mediaStream);
      const dest = ctx.createMediaStreamDestination();

      // Master Make-Up Gain Node: 1.7x base gain boost (2.0x in speakerphone mode)
      const masterGain = ctx.createGain();
      const isSpeaker = audioOutputModeRef.current === 'speaker';
      const baseMasterGain = isSpeaker ? 2.0 : 1.7;
      masterGain.gain.setValueAtTime(baseMasterGain, ctx.currentTime);

      const currentMode = noiseSuppressionLevelRef.current;

      // 1. Gürültü Engelleme KAPALI: Doğrudan Master Gain hattı üzerinden tam netlikte ve gür ses
      if (currentMode === 'off') {
        source.connect(masterGain);
        masterGain.connect(dest);

        audioFilterNodesRef.current = {
          source,
          masterGainNode: masterGain,
          dest
        };

        const processedTrack = dest.stream.getAudioTracks()[0];
        if (processedTrack) {
          filteredAudioTrackRef.current = processedTrack;
          processedTrack.enabled = !isMutedRef.current;
          console.log('[WebRTC] Gürültü engelleme KAPALI: Filtresiz direkt ses aktarımı (Make-Up Gain aktif).');
          return processedTrack;
        }
        return micTrack;
      }

      // 2. Gürültü Engelleme STANDART / YÜKSEK: İnsan sesini yutmayan doğal DSP & Noise Gate hattı
      // High-Pass Filter: 85Hz cutoff (sadece masa titreşimi ve kasa dip uğultularını keser, ses gövdesini korur)
      const highPass = ctx.createBiquadFilter();
      highPass.type = 'highpass';
      highPass.frequency.setValueAtTime(85, ctx.currentTime);
      highPass.Q.setValueAtTime(0.707, ctx.currentTime);

      // Elektrik şebeke 50Hz / 60Hz Notch filtreleri
      const notch50 = ctx.createBiquadFilter();
      notch50.type = 'notch';
      notch50.frequency.setValueAtTime(50, ctx.currentTime);
      notch50.Q.setValueAtTime(4.0, ctx.currentTime);

      const notch60 = ctx.createBiquadFilter();
      notch60.type = 'notch';
      notch60.frequency.setValueAtTime(60, ctx.currentTime);
      notch60.Q.setValueAtTime(4.0, ctx.currentTime);

      // Speech Formant EQ: 2400Hz (+2.5dB) insan konuşma berraklığı
      const speechEQ = ctx.createBiquadFilter();
      speechEQ.type = 'peaking';
      speechEQ.frequency.setValueAtTime(2400, ctx.currentTime);
      speechEQ.Q.setValueAtTime(1.0, ctx.currentTime);
      speechEQ.gain.setValueAtTime(2.5, ctx.currentTime);

      // Low-Pass Filter: 8000Hz (mekanik tuş klikleri ve sert tiz parazitleri keser, sesin doğallığını bozmaz)
      const lowPass = ctx.createBiquadFilter();
      lowPass.type = 'lowpass';
      lowPass.frequency.setValueAtTime(8000, ctx.currentTime);
      lowPass.Q.setValueAtTime(0.707, ctx.currentTime);

      // Şeffaf Dinamik Kompresör (ses patlamalarını önler, uzaktaki fısıltıları toparlar)
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-24, ctx.currentTime);
      compressor.knee.setValueAtTime(30, ctx.currentTime);
      compressor.ratio.setValueAtTime(3, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.25, ctx.currentTime);

      // Dinamik Noise Gate GainNode
      const gateGain = ctx.createGain();
      gateGain.gain.setValueAtTime(1.0, ctx.currentTime);

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.15;

      // Filtre zinciri bağlantısı:
      source.connect(highPass);
      highPass.connect(notch50);
      notch50.connect(notch60);
      notch60.connect(speechEQ);
      speechEQ.connect(lowPass);
      lowPass.connect(compressor);
      compressor.connect(gateGain);
      gateGain.connect(analyser);
      analyser.connect(masterGain);
      masterGain.connect(dest);

      // Doğal İnsan Sesi Noise Gate Döngüsü:
      // Açılma Eşiği (Open Threshold): -52 dB (~0.0025 RMS)
      // Kapanma Eşiği (Close Threshold): -56 dB (~0.0016 RMS)
      // Attack: 5ms, Hold: 350ms (cümle aralarında nefes alırken kapı açık kalır), Release: 150ms
      // Floor Gain: 0.04 (asla tam 0 olmaz, harf sonları yutulmaz)
      const dataArray = new Float32Array(analyser.fftSize);
      const OPEN_THRESHOLD = currentMode === 'high' ? 0.0028 : 0.0022;
      const CLOSE_THRESHOLD = currentMode === 'high' ? 0.0018 : 0.0014;
      let isGateOpen = true;
      let lastSpeechTime = Date.now();

      const interval = setInterval(() => {
        if (!analyser || !gateGain || !ctx || ctx.state === 'closed') return;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
          return;
        }

        analyser.getFloatTimeDomainData(dataArray);
        let sumSquares = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sumSquares += dataArray[i] * dataArray[i];
        }
        const rms = Math.sqrt(sumSquares / dataArray.length);
        const now = Date.now();

        if (rms >= OPEN_THRESHOLD) {
          lastSpeechTime = now;
          if (!isGateOpen) {
            isGateOpen = true;
            // 5ms Attack Time
            gateGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.005);
          }
        } else if (rms <= CLOSE_THRESHOLD) {
          // 350ms Hold Time
          if (isGateOpen && (now - lastSpeechTime > 350)) {
            isGateOpen = false;
            // 150ms Release Time to 0.04 floor gain
            gateGain.gain.setTargetAtTime(0.04, ctx.currentTime, 0.15);
          }
        } else {
          if (isGateOpen) {
            lastSpeechTime = now;
          }
        }
      }, 20);

      audioFilterNodesRef.current = {
        source,
        highPass,
        notch50,
        notch60,
        speechEQ,
        lowPass,
        compressor,
        gainNode: gateGain,
        masterGainNode: masterGain,
        analyser,
        dest,
        interval
      };

      const processedTrack = dest.stream.getAudioTracks()[0];
      if (processedTrack) {
        filteredAudioTrackRef.current = processedTrack;
        processedTrack.enabled = !isMutedRef.current;
        console.log(`[WebRTC] İnsan sesi odaklı Noise Gate (${currentMode.toUpperCase()}) aktif.`);
        return processedTrack;
      }
      return micTrack;
    } catch (err) {
      console.warn('[WebRTC] Audio pipeline initialization error, fallback to raw mic:', err);
      return micTrack;
    }
  }, [cleanupAudioFilterPipeline]);

  // iOS / Safari Background Visibility & Screen Share Keepalive
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (audioContextRef.current?.state === 'suspended') void audioContextRef.current.resume().catch(() => {});
        remoteAudioElementsRef.current.forEach(audio => {
          if (audio.srcObject) void audio.play().catch(() => {});
        });
        console.log('[WebRTC] Uygulama ön plana geldi (foreground).');
        if (isScreenSharingRef.current && screenStreamRef.current) {
          const videoTrack = screenStreamRef.current.getVideoTracks()[0];
          if (videoTrack && videoTrack.readyState === 'live') {
            setIsScreenSharePaused(videoTrack.muted);
            console.log('[WebRTC] Sekmeye geri dönüldü, ekran izi canlı.');
            // Re-acquire wake lock if released by iOS during background
            requestWakeLock();

            // Resume audio context if suspended
            if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
              audioContextRef.current.resume().catch(() => {});
            }

            // Ensure silent keepalive audio is playing
            if (silentAudioElRef.current && silentAudioElRef.current.paused) {
              silentAudioElRef.current.play().catch(() => {});
            }

            // Refresh video senders on active peer connections
            peerConnectionsRef.current.forEach((pc) => {
              const senders = pc.getSenders();
              const videoSender = screenSendersRef.current.get([...peerConnectionsRef.current].find(([, connection]) => connection === pc)?.[0] || '');
              if (videoSender) {
                videoSender.replaceTrack(videoTrack).catch(() => {});
              }
            });
          }
        }
      } else {
        console.log('[WebRTC] Uygulama arka plana geçti (backgrounded), ekran yayını ve WebRTC bağlantısı korunuyor.');
        // Arka planda AudioContext askıya alınmaya çalışılırsa devam ettir
        if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
          audioContextRef.current.resume().catch(() => {});
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [requestWakeLock]);

  // Clean WebRTC streams, peer connections, and audio hardware
  const cleanupWebRTC = useCallback(() => {
    releaseWakeLock();
    stopBackgroundKeepAlive();
    setIsScreenSharePaused(false);
    setScreenShareNotice(null);
    cleanupAudioFilterPipeline();

    if (speakingIntervalRef.current) {
      clearInterval(speakingIntervalRef.current);
      speakingIntervalRef.current = null;
    }

    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }

    // Stop screen sharing tracks if active
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (e) {
          console.warn('[WebRTC] Error stopping screen track:', e);
        }
      });
      screenStreamRef.current = null;
    }

    if (mixedAudioTrackRef.current) {
      try {
        mixedAudioTrackRef.current.stop();
      } catch (e) {}
      mixedAudioTrackRef.current = null;
    }

    if (originalCameraTrackRef.current) {
      try {
        originalCameraTrackRef.current.stop();
      } catch (e) {}
      originalCameraTrackRef.current = null;
    }

    originalMicTrackRef.current = null;

    // Stop all local tracks explicitly to turn off camera LED and mic
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (e) {
          console.warn('[WebRTC] Error stopping track:', e);
        }
      });
      localStreamRef.current = null;
    }
    
    cameraSendersRef.current.clear();
    screenMixCleanupRef.current?.(); screenMixCleanupRef.current = null;
    screenSendersRef.current.clear();
    remoteScreenIdsRef.current.clear();
    setLocalStream(null);
    setLocalScreenStream(null);
    isScreenSharingRef.current = false;
    setIsScreenSharing(false);
    setIsScreenAudioEnabled(false);

    // Close all P2P peer connections and clear listeners
    peerConnectionsRef.current.forEach((pc) => {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch (e) {
        console.warn('[WebRTC] Error closing RTCPeerConnection:', e);
      }
    });
    peerConnectionsRef.current.clear();
    pendingCandidatesRef.current.clear();

    // Clean remote audio elements
    remoteAudioElementsRef.current.forEach((audio) => {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
    });
    remoteAudioElementsRef.current.clear();

    setRemoteStreams(new Map());
    setIsSpeakingLocal(false);
    setMediaPermissionError(null);
  }, []);

  // Process queued ICE candidates after remote description is set
  const processQueuedCandidates = async (remoteSocketId: string, pc: RTCPeerConnection) => {
    const queue = pendingCandidatesRef.current.get(remoteSocketId);
    if (queue && queue.length > 0) {
      while (queue.length > 0) {
        const candidate = queue.shift();
        if (candidate) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (e) {
            console.debug('[WebRTC] Failed to apply queued ICE candidate:', e);
          }
        }
      }
    }
    pendingCandidatesRef.current.delete(remoteSocketId);
  };

  // Setup Local Media (Audio + Video) with flexible constraints to prevent camera crashes
  const setupLocalMedia = useCallback(async (preferVideo: boolean = false) => {
    try {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          try { track.stop(); } catch (e) {}
        });
        localStreamRef.current = null;
      }

      let stream: MediaStream;
      const vConstraints = getVideoConstraintsForResolution(resolutionRef.current, participantCountRef.current);
      const aConstraints = getAudioTrackConstraints(noiseSuppressionLevelRef.current);

      if (preferVideo) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: aConstraints,
            video: { ...vConstraints, facingMode: cameraFacingModeRef.current }
          });
          setIsVideoOff(false);
        } catch (videoErr) {
          console.warn('[WebRTC] Camera access failed, falling back to audio only:', videoErr);
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: aConstraints,
              video: false
            });
            setIsVideoOff(true);
          } catch (audioErr) {
            console.warn('[WebRTC] Audio access failed:', audioErr);
            throw audioErr;
          }
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: aConstraints,
          video: false
        });
        setIsVideoOff(true);
      }

      localStreamRef.current = stream;
      setLocalStream(stream);

      const micTrack = stream.getAudioTracks()[0];
      if (micTrack) {
        originalMicTrackRef.current = micTrack;
        micTrack.enabled = !isMutedRef.current;
        try {
          createAudioFilterPipeline(micTrack);
        } catch (e) {}
      }

      const camTrack = stream.getVideoTracks()[0];
      if (camTrack) {
        originalCameraTrackRef.current = camTrack;
      }

      // Web Audio API Speaking Detection
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyserRef.current = analyser;

        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let wasSpeaking = false;

        speakingIntervalRef.current = setInterval(() => {
          if (isMutedRef.current || !analyserRef.current) {
            if (wasSpeaking) {
              wasSpeaking = false;
              setIsSpeakingLocal(false);
              if (socket && roomIdRef.current) {
                socket.emit('voice_update_status', {
                  roomId: roomIdRef.current,
                  isSpeaking: false
                });
              }
            }
            return;
          }

          analyserRef.current.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const average = sum / dataArray.length;
          const isNowSpeaking = average > 18;

          if (isNowSpeaking !== wasSpeaking) {
            wasSpeaking = isNowSpeaking;
            setIsSpeakingLocal(isNowSpeaking);
            if (socket && roomIdRef.current) {
              socket.emit('voice_update_status', {
                roomId: roomIdRef.current,
                isSpeaking: isNowSpeaking
              });
            }
          }
        }, 120);
      }

      return stream;
    } catch (err: any) {
      console.warn('[WebRTC] Media access error:', err);
      setMediaPermissionError('Kamera veya mikrofon erişimi sağlanamadı. Lütfen tarayıcı izinlerini kontrol edin.');
      return null;
    }
  }, [cleanupWebRTC, socket]);

  // Create Peer Connection with pre-allocated Video & Audio Transceivers
  const createPeerConnection = useCallback((remoteSocketId: string, currentLocalStream: MediaStream | null, deferSenders = false) => {
    if (peerConnectionsRef.current.has(remoteSocketId)) {
      return peerConnectionsRef.current.get(remoteSocketId)!;
    }

    const pc = new RTCPeerConnection(ICE_SERVERS);
    peerConnectionsRef.current.set(remoteSocketId, pc);

    if (!deferSenders) {
    // 1. Transceivers & Track Configuration
    const audioTrack = mixedAudioTrackRef.current || currentLocalStream?.getAudioTracks()[0] || null;
    const videoTrack = currentLocalStream?.getVideoTracks()[0] || null;

    if (audioTrack) {
      pc.addTrack(audioTrack, currentLocalStream!);
    } else {
      pc.addTransceiver('audio', { direction: 'sendrecv' });
    }

    if (videoTrack) {
      const sender = pc.addTrack(videoTrack, currentLocalStream!);
      cameraSendersRef.current.set(remoteSocketId, sender);
      applySenderBitrateLimit(sender, participantCountRef.current, resolutionRef.current);
    } else {
      const transceiver = pc.addTransceiver('video', { direction: 'sendrecv' });
      cameraSendersRef.current.set(remoteSocketId, transceiver.sender);
    }

    // Reserve independent camera and screen channels before the first offer.
    // Camera/share toggles can then replace tracks without simultaneous SDP offers.
    const screenTrack = isScreenSharingRef.current ? screenStreamRef.current?.getVideoTracks()[0] : null;
    const screenTransceiver = pc.addTransceiver(screenTrack || 'video', {
      direction: 'sendrecv',
      ...(screenTrack && screenStreamRef.current ? { streams: [screenStreamRef.current], sendEncodings: [getScreenShareProfile(screenTrack)] } : {}),
    });
    screenSendersRef.current.set(remoteSocketId, screenTransceiver.sender);
    if (screenTrack) void applySenderBitrateLimit(screenTransceiver.sender, participantCountRef.current, 'auto', true);

    }

    // 2. ICE Candidate Event
    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit('voice_ice_candidate', {
          targetSocketId: remoteSocketId,
          candidate: event.candidate
        });
      }
    };

    // 3. Remote Track Handling (ontrack with single track fallback and onunmute trigger)
    pc.ontrack = (event) => {
      const track = event.track;
      const stream = event.streams[0] || new MediaStream([track]);
      
      const screenStreamId = remoteScreenIdsRef.current.get(remoteSocketId);
      const screenTrackId = remoteScreenTrackIdsRef.current.get(remoteSocketId);

      const isScreenTrack = track.kind === 'video' && (
        event.transceiver === pc.getTransceivers().filter(t => t.mid !== null && t.receiver.track.kind === 'video')[1] ||
        event.transceiver.sender === screenSendersRef.current.get(remoteSocketId) ||
        (screenTrackId && track.id === screenTrackId) ||
        (screenStreamId && stream.id === screenStreamId) ||
        (track.contentHint === 'detail' || track.contentHint === 'motion') ||
        (track.label && (track.label.toLowerCase().includes('screen') || track.label.toLowerCase().includes('monitor') || track.label.toLowerCase().includes('display') || track.label.toLowerCase().includes('window'))) ||
        (stream.id && stream.id.toLowerCase().includes('screen'))
      );

      const streamKey = isScreenTrack ? `${remoteSocketId}-screen` : remoteSocketId;
      console.log(`[WebRTC] ontrack received: peer=${remoteSocketId}, kind=${track.kind}, type=${isScreenTrack ? 'screen' : 'camera'}, id=${track.id}`);

      track.onunmute = () => {
        console.log(`[WebRTC] Remote track onunmute: peer=${remoteSocketId}, type=${isScreenTrack ? 'screen' : 'camera'}`);
        setRemoteStreams((prev) => {
          const next = new Map(prev);
          const current = next.get(streamKey);
          next.set(streamKey, new MediaStream(current?.getTracks() || [track]));
          return next;
        });
      };

      track.onmute = () => {
        console.log(`[WebRTC] Remote track onmute: peer=${remoteSocketId}, type=${isScreenTrack ? 'screen' : 'camera'}`);
      };

      track.onended = () => {
        console.log(`[WebRTC] Remote track onended: peer=${remoteSocketId}, type=${isScreenTrack ? 'screen' : 'camera'}`);
        setRemoteStreams((prev) => {
          const next = new Map(prev);
          if (next.get(streamKey)?.getTracks().some(t => t.id === track.id)) next.delete(streamKey);
          return next;
        });
      };

      setRemoteStreams((prev) => {
        const next = new Map(prev);
        const existing = next.get(streamKey);
        if (existing) {
          const oldSameKind = existing.getTracks().find((t) => t.kind === track.kind);
          if (oldSameKind && oldSameKind.id !== track.id) {
            existing.removeTrack(oldSameKind);
            existing.addTrack(track);
          } else if (!oldSameKind) {
            existing.addTrack(track);
          }
          next.set(streamKey, new MediaStream(existing.getTracks()));
        } else {
          next.set(streamKey, new MediaStream([track]));
        }
        return next;
      });

      if (track.kind === 'audio' && !isScreenTrack) {
        let audioEl = remoteAudioElementsRef.current.get(remoteSocketId);
        if (!audioEl) {
          audioEl = new Audio();
          audioEl.autoplay = true;
          (audioEl as any).playsInline = true;
          remoteAudioElementsRef.current.set(remoteSocketId, audioEl);
          document.body.appendChild(audioEl);
        }
        audioEl.srcObject = new MediaStream([track]);
        audioEl.muted = isDeafenedRef.current;

        // Apply custom user volume (0% to 200%)
        const uId = remoteUserIdRef.current.get(remoteSocketId) || 0;
        const savedVolume = userVolumesRef.current[uId] ?? 100;
        audioEl.volume = Math.max(0, Math.min(1, savedVolume / 100));

        // Play through the media element only. A parallel Web Audio connection
        // bypassed mute, output selection, and kept playing stale tracks.
        audioEl.play().catch((e) => console.debug('[WebRTC] Remote audio autoplay:', e));
      }
    };

    // 4. Connection State Management with Automatic ICE Restart
    pc.onconnectionstatechange = async () => {
      console.log(`[WebRTC] Connection state with ${remoteSocketId}:`, pc.connectionState);
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        console.log(`[WebRTC] Connection lost with ${remoteSocketId}, attempting automatic ICE restart...`);
        try {
          const offer = {
            ...await pc.createOffer({ iceRestart: true }),
            screenStreamId: screenStreamRef.current?.id || null,
            screenTrackId: screenStreamRef.current?.getVideoTracks()[0]?.id || null
          };
          await pc.setLocalDescription(offer);
          if (socket && roomIdRef.current) {
            socket.emit('voice_offer', { targetSocketId: remoteSocketId, offer });
          }
        } catch (err) {
          console.warn('[WebRTC] ICE restart failed:', err);
        }
      } else if (pc.connectionState === 'closed') {
        const audioEl = remoteAudioElementsRef.current.get(remoteSocketId);
        if (audioEl) {
          audioEl.pause();
          audioEl.remove();
          remoteAudioElementsRef.current.delete(remoteSocketId);
        }
        const gainNode = remoteGainNodesRef.current.get(remoteSocketId);
        if (gainNode) {
          try { gainNode.disconnect(); } catch (e) {}
          remoteGainNodesRef.current.delete(remoteSocketId);
        }
        setRemoteStreams((prev) => {
          const next = new Map(prev);
          next.delete(remoteSocketId);
          next.delete(`${remoteSocketId}-screen`);
          return next;
        });
      }
    };

    return pc;
  }, [socket]);

  // Toggle Mute (Microphone)
  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);

    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
    }

    if (originalMicTrackRef.current) {
      originalMicTrackRef.current.enabled = !nextMuted;
    }

    if (socket && roomIdRef.current) {
      socket.emit('voice_update_status', {
        roomId: roomIdRef.current,
        isMuted: nextMuted
      });
    }
  }, [isMuted, socket]);

  // Toggle Video (Camera) with Full Renegotiation & Track Replacement
  const toggleVideo = useCallback(async () => {
    if (!isVideoOff) {
      // 1. Turn Camera OFF: Stop tracks so hardware indicator LED turns off
      const videoTracks = localStreamRef.current?.getVideoTracks() || [];
      videoTracks.forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });

      originalCameraTrackRef.current = null;

      // Replace sender track with null across all active peer connections
      peerConnectionsRef.current.forEach((pc, sId) => {
        const videoSender = cameraSendersRef.current.get(sId) || pc.getSenders().find((s) => s.track?.kind === 'video' && s !== screenSendersRef.current.get(sId));
        if (videoSender) {
          videoSender.replaceTrack(null).catch(() => {});
        }
      });

      setIsVideoOff(true);
      if (localStreamRef.current) {
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      }

      if (socket && roomIdRef.current) {
        socket.emit('voice_update_status', {
          roomId: roomIdRef.current,
          isVideoOff: true
        });
      }
    } else {
      // 2. Turn Camera ON: Get new video stream, replaceTrack, and Renegotiate with all peers
      try {
        const vConstraints = getVideoConstraintsForResolution(resolutionRef.current, participantCountRef.current);
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { ...vConstraints, facingMode: cameraFacingModeRef.current }
        });
        const newVideoTrack = camStream.getVideoTracks()[0];

        if (newVideoTrack) {
          originalCameraTrackRef.current = newVideoTrack;

          if (!localStreamRef.current) {
            localStreamRef.current = new MediaStream();
          }
          // Remove any stopped old video tracks
          localStreamRef.current.getVideoTracks().forEach((t) => {
            try { t.stop(); } catch (e) {}
            localStreamRef.current?.removeTrack(t);
          });
          localStreamRef.current.addTrack(newVideoTrack);
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));

          // Update each peer connection
          for (const [sId, pc] of peerConnectionsRef.current.entries()) {
            let videoSender = cameraSendersRef.current.get(sId);
            if (!videoSender) {
              videoSender = pc.getSenders().find((s) => s.track?.kind === 'video' && s !== screenSendersRef.current.get(sId));
            }

            let needsNegotiation = false;
            if (videoSender) {
              await videoSender.replaceTrack(newVideoTrack).catch(() => {});
              cameraSendersRef.current.set(sId, videoSender);
              applySenderBitrateLimit(videoSender, participantCountRef.current, resolutionRef.current);
            } else {
              needsNegotiation = true;
              const sender = pc.addTrack(newVideoTrack, localStreamRef.current);
              cameraSendersRef.current.set(sId, sender);
              applySenderBitrateLimit(sender, participantCountRef.current, resolutionRef.current);
            }

            const transceiver = pc.getTransceivers().find(t => t.sender === videoSender || (t.receiver?.track?.kind === 'video' && t.sender !== screenSendersRef.current.get(sId)));
            if (transceiver && (transceiver.direction === 'recvonly' || transceiver.direction === 'inactive')) {
              transceiver.direction = 'sendrecv';
              needsNegotiation = true;
            }

            if (needsNegotiation) try {
              const rawOffer = await pc.createOffer();
              const tunedSdp = tuneSdpForAudioOpus(rawOffer.sdp || '');
              const offer = {
                type: rawOffer.type,
                sdp: tunedSdp,
                screenStreamId: screenStreamRef.current?.id || null,
                screenTrackId: screenStreamRef.current?.getVideoTracks()[0]?.id || null
              };
              await pc.setLocalDescription(offer);
              socket?.emit('voice_offer', { targetSocketId: sId, offer });
            } catch (renegErr) {
              console.warn('[WebRTC] Camera enable renegotiation:', renegErr);
            }
          }

          setIsVideoOff(false);
          if (socket && roomIdRef.current) {
            socket.emit('voice_update_status', {
              roomId: roomIdRef.current,
              isVideoOff: false
            });
          }
        }
      } catch (err) {
        console.warn('[WebRTC] Camera enable failed:', err);
        alert('Kamera açılamadı. Lütfen kamera izinlerini kontrol edin.');
      }
    }
  }, [isVideoOff, socket]);

  // Toggle Deafen (Kulaklık)
  const toggleDeafen = useCallback(() => {
    const nextDeafen = !isDeafened;
    setIsDeafened(nextDeafen);

    remoteAudioElementsRef.current.forEach((audio) => {
      audio.muted = nextDeafen;
    });

    if (socket && roomIdRef.current) {
      socket.emit('voice_update_status', {
        roomId: roomIdRef.current,
        isDeafened: nextDeafen
      });
    }
  }, [isDeafened, socket]);

  // Stop Screen Share (Revert to camera or off, and restore clean microphone audio)
  const stopScreenShare = useCallback(async () => {
    screenMixCleanupRef.current?.(); screenMixCleanupRef.current = null;
    const cameraTrack = localStreamRef.current?.getVideoTracks()[0];
    if (cameraTrack?.readyState === "live") void cameraTrack.applyConstraints({ ...getVideoConstraintsForResolution(resolutionRef.current, participantCountRef.current), facingMode: cameraFacingModeRef.current }).catch(() => {});
    // 1. Stop all screen media tracks (both video & system audio)
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (e) {
          console.warn('[WebRTC] Error stopping screen track:', e);
        }
      });
      screenStreamRef.current = null;
    }

    if (mixedAudioTrackRef.current) {
      try {
        mixedAudioTrackRef.current.stop();
      } catch (e) {}
      mixedAudioTrackRef.current = null;
    }

    isScreenSharingRef.current = false;
    setIsScreenSharing(false);
    setIsScreenAudioEnabled(false);
    stopBackgroundKeepAlive();
    releaseWakeLock();

    // 2. Restore microphone audio track across all active peer connections
    const restoreMicTrack = originalMicTrackRef.current || localStreamRef.current?.getAudioTracks()[0] || null;
    if (restoreMicTrack) {
      restoreMicTrack.enabled = !isMutedRef.current;
      for (const [, pc] of peerConnectionsRef.current.entries()) {
        const senders = pc.getSenders();
        const audioSender = senders.find((s) => s.track?.kind === 'audio');
        if (audioSender) {
          await audioSender.replaceTrack(restoreMicTrack).catch((err) => {
            console.warn('[WebRTC] Restore audio track warning:', err);
          });
        }
      }
    }

    // 3. Determine replacement video track: restore camera track if camera was previously on
    let replacementTrack: MediaStreamTrack | null = null;
    const shouldRestoreCamera = !isVideoOffRef.current;

    if (shouldRestoreCamera) {
      try {
        if (originalCameraTrackRef.current && originalCameraTrackRef.current.readyState === 'live') {
          replacementTrack = originalCameraTrackRef.current;
        } else {
          const vConstraints = getVideoConstraintsForResolution(resolutionRef.current, participantCountRef.current);
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: { ...vConstraints, facingMode: cameraFacingModeRef.current }
          });
          replacementTrack = camStream.getVideoTracks()[0] || null;
          originalCameraTrackRef.current = replacementTrack;
        }
      } catch (camErr) {
        console.warn('[WebRTC] Restoring camera after screen share failed:', camErr);
        replacementTrack = null;
        setIsVideoOff(true);
      }
    } else {
      replacementTrack = null;
    }

    setIsScreenSharePaused(false);
    // Keep the screen channel negotiated so restart never disturbs camera/audio.
    await Promise.allSettled([...screenSendersRef.current.values()].map(sender => sender.replaceTrack(null)));

    // 5. Update local state
    setLocalScreenStream(null);
    if (localStreamRef.current) {
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
    }

    // 6. Notify socket room
    if (socket && roomIdRef.current) {
      socket.emit('screen_share_status', {
        roomId: roomIdRef.current,
        isSharing: false,
        isScreenAudioEnabled: false
      });
      socket.emit('voice_update_status', {
        roomId: roomIdRef.current,
        isVideoOff: !replacementTrack,
        isScreenSharing: false,
        isScreenAudioEnabled: false
      });
    }
  }, [socket]);

  // Start Screen Share with progressive fallback & Web Audio API mixing (Cross-platform Android, iOS, iPad, Tablet & Desktop)
  const startScreenShare = useCallback(async (withAudio = false, targetFps: ScreenShareFps = 30): Promise<boolean> => {
    try {
      setScreenShareNotice(null);
      if (!checkCanScreenShare()) {
        setScreenShareNotice('Bu tarayıcı ekran paylaşımını desteklemiyor. Destekleyen bir tarayıcı veya bilgisayar kullanın.');
        return false;
      }
      // 1. Evrensel Kademeli Ekran Yakalama Motoru (requestScreenStream)
      const screenStream = await requestScreenStream(withAudio, targetFps);

      if (!screenStream) {
        return false;
      }

      const screenVideoTrack = screenStream.getVideoTracks()[0];
      if (!screenVideoTrack) {
        console.warn('[WebRTC] Paylaşılacak video akışı bulunamadı.');
        return false;
      }

      // Track'in kesinlikle aktif ve enabled olduğundan emin ol
      screenVideoTrack.enabled = true;

      // Save previous camera track if it was active
      const existingCamTrack = localStreamRef.current?.getVideoTracks()[0];
      if (existingCamTrack && existingCamTrack !== screenVideoTrack) {
        originalCameraTrackRef.current = existingCamTrack;
      }

      screenStreamRef.current = screenStream;
      isScreenSharingRef.current = true;

      // 2. Audio Handling & Mixing (Web Audio API for simultaneous Mic + System Audio)
      const screenAudioTrack = screenStream.getAudioTracks()[0];
      if (withAudio && screenAudioTrack) {
        setIsScreenAudioEnabled(true);
        try {
          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioCtx) {
            const audioCtx = audioContextRef.current || new AudioCtx();
            audioContextRef.current = audioCtx;
            if (audioCtx.state === 'suspended') {
              await audioCtx.resume();
            }

            const destination = audioCtx.createMediaStreamDestination();
            const mixBus = audioCtx.createDynamicsCompressor();
            const mixSources: MediaStreamAudioSourceNode[] = [];
            screenMixCleanupRef.current?.();
            screenMixCleanupRef.current = () => { mixSources.forEach(source => source.disconnect()); mixBus.disconnect(); };
            mixBus.connect(destination);

            // Connect local mic stream if present
            const micTrack = localStreamRef.current?.getAudioTracks()[0];
            if (micTrack && micTrack.readyState === 'live') {
              originalMicTrackRef.current = micTrack;
              const micSource = audioCtx.createMediaStreamSource(new MediaStream([micTrack]));
              micSource.connect(mixBus);
              mixSources.push(micSource);
            }

            // Connect system audio stream
            const screenSource = audioCtx.createMediaStreamSource(new MediaStream([screenAudioTrack]));
            screenSource.connect(mixBus);
            mixSources.push(screenSource);

            const mixedTrack = destination.stream.getAudioTracks()[0];
            mixedAudioTrackRef.current = mixedTrack;

            // Replace audio track across all active peer connections
            for (const [, pc] of peerConnectionsRef.current.entries()) {
              const audioSender = pc.getSenders().find((s) => s.track?.kind === 'audio');
              if (audioSender) {
                await audioSender.replaceTrack(mixedTrack).catch((err) => {
                  console.warn('[WebRTC] Mixed audio track replacement error:', err);
                });
              }
            }
          }
        } catch (audioMixErr) {
          console.warn('[WebRTC] System audio mixing warning, falling back to screen audio:', audioMixErr);
        }
      } else {
        setIsScreenAudioEnabled(false);
      }

      // The screen channel is reserved on every connection; no SDP glare when
      // multiple people enable cameras or share simultaneously.
      await Promise.all([...peerConnectionsRef.current].map(async ([id, pc]) => {
        const sender = screenSendersRef.current.get(id);
        if (!sender || pc.signalingState === 'closed') return;
        await sender.replaceTrack(screenVideoTrack);
        await applySenderBitrateLimit(sender, participantCountRef.current, 'auto', true);
      }));

      // 4. Update local streams
      setLocalScreenStream(screenStream);
      if (localStreamRef.current) {
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      }

      isScreenSharingRef.current = true;
      setIsScreenSharing(true);

      // 5. Notify socket room
      if (socket && roomIdRef.current) {
        socket.emit('screen_share_status', {
          roomId: roomIdRef.current,
          isSharing: true,
          screenStreamId: screenStream.id,
          screenTrackId: screenVideoTrack.id,
          isScreenAudioEnabled: Boolean(screenAudioTrack),
          withAudio: Boolean(screenAudioTrack)
        });
        socket.emit('voice_update_status', {
          roomId: roomIdRef.current,
          isVideoOff: false,
          isScreenSharing: true,
          isScreenAudioEnabled: Boolean(screenAudioTrack)
        });
      }

      // 6. Arka Plan Koruma ve Ekran Uykusunu Engelleme (iOS Safari / Mobile Keep-Alive)
      startBackgroundKeepAlive();
      requestWakeLock();

      // A temporarily muted capture track remains attached. The OS may resume it
      // on foreground; ending capture requires a fresh user-approved picker.
      screenVideoTrack.onmute = () => setIsScreenSharePaused(true);
      screenVideoTrack.onunmute = () => {
        setIsScreenSharePaused(false);
        screenSendersRef.current.forEach(sender => { void sender.replaceTrack(screenVideoTrack).catch(() => {}); });
      };
      screenVideoTrack.onended = () => {
        void stopScreenShare().finally(() => setScreenShareNotice('Telefon veya tarayıcı ekran paylaşımını durdurdu. Devam etmek için yeniden başlatın.'));
      };

      if (screenAudioTrack) {
        screenAudioTrack.onended = () => {
          console.log('[WebRTC] Sistem sesi paylaşımı sonlandırıldı (onended)');
        };
      }

      return true;
    } catch (error: any) {
      console.warn('[WebRTC] Ekran yakalama hatası:', error?.message || error);
      await stopScreenShare();
      setScreenShareNotice('Ekran paylaşımı başlatılamadı. Tekrar deneyin.');
      return false;
    }
  }, [socket, stopScreenShare]);

  // Toggle Screen Share (defaults to false or accepts boolean)
  const toggleScreenShare = useCallback(async (withAudio = false, targetFps: ScreenShareFps = 30) => {
    if (isScreenSharingRef.current) {
      await stopScreenShare();
    } else {
      await startScreenShare(withAudio, targetFps);
    }
  }, [startScreenShare, stopScreenShare]);

  // Host force actions
  const handleRemoteForceMute = useCallback(() => {
    setIsMuted(true);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => { t.enabled = false; });
    }
    if (originalMicTrackRef.current) {
      originalMicTrackRef.current.enabled = false;
    }
    if (socket && roomIdRef.current) {
      socket.emit('voice_update_status', {
        roomId: roomIdRef.current,
        isMuted: true
      });
    }
  }, [socket]);

  const handleRemoteForceCameraOff = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((track) => {
        track.stop();
        localStreamRef.current?.removeTrack(track);
      });
    }
    peerConnectionsRef.current.forEach((pc) => {
      const senders = pc.getSenders();
      const videoSender = cameraSendersRef.current.get([...peerConnectionsRef.current].find(([, connection]) => connection === pc)?.[0] || '');
      if (videoSender) {
        videoSender.replaceTrack(null).catch(() => {});
      }
    });

    setIsVideoOff(true);
    if (socket && roomIdRef.current) {
      socket.emit('voice_update_status', {
        roomId: roomIdRef.current,
        isVideoOff: true
      });
    }
  }, [socket]);

  // Connect to a peer (called when a user joins)
  const initiateOfferToPeer = useCallback(async (targetSocketId: string, targetUserId?: number) => {
    if (!socket || !targetSocketId) return;
    if (targetUserId) {
      remoteUserIdRef.current.set(targetSocketId, targetUserId);
    }
    let stream = localStreamRef.current;
    if (!stream) stream = await setupLocalMedia(false);

    const pc = createPeerConnection(targetSocketId, stream);
    try {
      const rawOffer = await pc.createOffer();
      const tunedSdp = tuneSdpForAudioOpus(rawOffer.sdp || '');
      const offer = {
        type: rawOffer.type,
        sdp: tunedSdp,
        screenStreamId: screenStreamRef.current?.id || null,
        screenTrackId: screenStreamRef.current?.getVideoTracks()[0]?.id || null
      };
      await pc.setLocalDescription(offer);

      socket.emit('voice_offer', {
        targetSocketId,
        offer
      });
    } catch (err) {
      console.warn('[WebRTC] Error creating voice offer:', err);
    }
  }, [socket, setupLocalMedia, createPeerConnection]);

  // Remove peer connection and free resources
  const removePeerConnection = useCallback((remoteSocketId: string) => {
    const pc = peerConnectionsRef.current.get(remoteSocketId);
    if (pc) {
      pc.close();
      peerConnectionsRef.current.delete(remoteSocketId);
    }
    pendingCandidatesRef.current.delete(remoteSocketId);
    cameraSendersRef.current.delete(remoteSocketId);
    screenSendersRef.current.delete(remoteSocketId);
    remoteScreenIdsRef.current.delete(remoteSocketId);
    remoteScreenTrackIdsRef.current.delete(remoteSocketId);
    remoteUserIdRef.current.delete(remoteSocketId);

    const audioEl = remoteAudioElementsRef.current.get(remoteSocketId);
    if (audioEl) {
      audioEl.pause();
      audioEl.remove();
      remoteAudioElementsRef.current.delete(remoteSocketId);
    }
    const gainNode = remoteGainNodesRef.current.get(remoteSocketId);
    if (gainNode) {
      try { gainNode.disconnect(); } catch (e) {}
      remoteGainNodesRef.current.delete(remoteSocketId);
    }

    setRemoteStreams((prev) => {
      const next = new Map(prev);
      next.delete(remoteSocketId);
      next.delete(`${remoteSocketId}-screen`);
      return next;
    });
  }, []);

  useEffect(() => {
    const states = new WeakMap<RTCPeerConnection, {budget?:number;good?:number}>();
    let sampling = false;
    const timer = setInterval(async () => {
      if (sampling) return; sampling = true;
      try { await Promise.allSettled([...peerConnectionsRef.current].map(async ([id, pc]) => {
        if (pc.connectionState !== 'connected') return;
        let state = states.get(pc); if (!state) { state = {}; states.set(pc, state); }
        await tuneConnection(pc, cameraSendersRef.current.get(id), screenSendersRef.current.get(id), peerConnectionsRef.current.size, state, resolutionRef.current);
      })); } finally { sampling = false; }
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  // Keep a background member's room reservation while its P2P media still arrives.
  useEffect(() => {
    if (!socket || !roomId) return;
    const received = new WeakMap<RTCPeerConnection, number>();
    let sampling = false;
    let disposed = false;
    const timer = setInterval(async () => {
      if (!socket.connected || sampling) return;
      sampling = true;
      const alive: string[] = [];
      try {
        await Promise.allSettled([...peerConnectionsRef.current].map(async ([id, pc]) => {
          if (pc.connectionState !== 'connected') return;
          const stats = await pc.getStats();
          let bytes = 0;
          stats.forEach(report => { if (report.type === 'inbound-rtp') bytes += report.bytesReceived || 0; });
          if (bytes > (received.get(pc) || 0)) alive.push(id);
          received.set(pc, bytes);
        }));
        if (!disposed && alive.length) socket.emit('voice_media_alive', { socketIds: alive });
      } finally { sampling = false; }
    }, 15_000);
    return () => { disposed = true; clearInterval(timer); };
  }, [socket, roomId]);

  // WebRTC Signaling Socket Listeners (handles both initial and renegotiation offers)
  useEffect(() => {
    if (!socket) return;

    const handleVoiceOffer = async (data: { senderSocketId: string; senderUserId: number; offer: any }) => {
      console.log(`[WebRTC] Received voice_offer from ${data.senderSocketId}`);
      if (data.senderUserId) {
        remoteUserIdRef.current.set(data.senderSocketId, data.senderUserId);
      }
      let stream = localStreamRef.current;
      if (!stream) stream = await setupLocalMedia(false);

      const pc = peerConnectionsRef.current.get(data.senderSocketId) || createPeerConnection(data.senderSocketId, stream, true);

      try {
        if (pc.signalingState !== 'stable') {
          const polite = (socket.id || '').localeCompare(data.senderSocketId) > 0;
          if (!polite) return;
          await pc.setLocalDescription({ type: 'rollback' });
        }
        if (data.offer?.screenStreamId) {
          remoteScreenIdsRef.current.set(data.senderSocketId, data.offer.screenStreamId);
        } else {
          remoteScreenIdsRef.current.delete(data.senderSocketId);
        }
        if (data.offer?.screenTrackId) {
          remoteScreenTrackIdsRef.current.set(data.senderSocketId, data.offer.screenTrackId);
        } else {
          remoteScreenTrackIdsRef.current.delete(data.senderSocketId);
          setRemoteStreams((prev) => {
            if (!prev.has(`${data.senderSocketId}-screen`)) return prev;
            const next = new Map(prev);
            next.delete(`${data.senderSocketId}-screen`);
            return next;
          });
        }
        await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
        // Answer on the offered channels. Adding local transceivers before
        // applying a remote offer leaves them unassociated and produces a
        // receive-only answer, so the caller never receives the answerer's camera.
        const negotiated = pc.getTransceivers().filter(t => t.mid !== null);
        const audio = negotiated.find(t => t.receiver.track.kind === 'audio');
        const videos = negotiated.filter(t => t.receiver.track.kind === 'video');
        if (audio) { audio.direction = 'sendrecv'; await audio.sender.replaceTrack(mixedAudioTrackRef.current || stream?.getAudioTracks()[0] || null); }
        if (videos[0]) {
          videos[0].direction = 'sendrecv';
          await videos[0].sender.replaceTrack(stream?.getVideoTracks()[0] || null);
          cameraSendersRef.current.set(data.senderSocketId, videos[0].sender);
          void applySenderBitrateLimit(videos[0].sender, participantCountRef.current, resolutionRef.current);
        }
        if (videos[1]) {
          videos[1].direction = 'sendrecv';
          await videos[1].sender.replaceTrack(isScreenSharingRef.current ? screenStreamRef.current?.getVideoTracks()[0] || null : null);
          screenSendersRef.current.set(data.senderSocketId, videos[1].sender);
        }
        // Discard abandoned local channels after a simultaneous initial offer.
        for (const extra of pc.getTransceivers().filter(t => t.mid === null)) {
          await extra.sender.replaceTrack(null);
          extra.stop();
        }
        await processQueuedCandidates(data.senderSocketId, pc);

        const rawAnswer = await pc.createAnswer();
        const tunedSdp = tuneSdpForAudioOpus(rawAnswer.sdp || '');
        const answer = {
          type: rawAnswer.type,
          sdp: tunedSdp,
          screenStreamId: screenStreamRef.current?.id || null,
          screenTrackId: screenStreamRef.current?.getVideoTracks()[0]?.id || null
        };
        await pc.setLocalDescription(answer);

        socket.emit('voice_answer', {
          targetSocketId: data.senderSocketId,
          answer
        });
      } catch (err) {
        console.warn('[WebRTC] Error handling voice offer/renegotiation:', err);
      }
    };

    const handleVoiceAnswer = async (data: { senderSocketId: string; answer: any }) => {
      console.log(`[WebRTC] Received voice_answer from ${data.senderSocketId}`);
      const pc = peerConnectionsRef.current.get(data.senderSocketId);
      if (pc && pc.signalingState === 'have-local-offer') {
        try {
          if (data.answer?.screenStreamId) {
            remoteScreenIdsRef.current.set(data.senderSocketId, data.answer.screenStreamId);
          } else {
            remoteScreenIdsRef.current.delete(data.senderSocketId);
          }
          if (data.answer?.screenTrackId) {
            remoteScreenTrackIdsRef.current.set(data.senderSocketId, data.answer.screenTrackId);
          } else {
            remoteScreenTrackIdsRef.current.delete(data.senderSocketId);
            setRemoteStreams((prev) => {
              if (!prev.has(`${data.senderSocketId}-screen`)) return prev;
              const next = new Map(prev);
              next.delete(`${data.senderSocketId}-screen`);
              return next;
            });
          }
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
          await processQueuedCandidates(data.senderSocketId, pc);
        } catch (err) {
          console.warn('[WebRTC] Error handling voice answer:', err);
        }
      }
    };

    const handleVoiceIceCandidate = async (data: { senderSocketId: string; candidate: any }) => {
      if (!data?.senderSocketId || !data?.candidate) return;
      const pc = peerConnectionsRef.current.get(data.senderSocketId);

      if (pc && pc.remoteDescription && pc.remoteDescription.type) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch (err) {
          console.warn('[WebRTC] Error adding ICE candidate:', err);
        }
      } else {
        const queue = pendingCandidatesRef.current.get(data.senderSocketId) || [];
        queue.push(data.candidate);
        pendingCandidatesRef.current.set(data.senderSocketId, queue);
      }
    };

    socket.on('voice_offer', handleVoiceOffer);
    socket.on('voice_answer', handleVoiceAnswer);
    socket.on('voice_ice_candidate', handleVoiceIceCandidate);

    return () => {
      socket.off('voice_offer', handleVoiceOffer);
      socket.off('voice_answer', handleVoiceAnswer);
      socket.off('voice_ice_candidate', handleVoiceIceCandidate);
    };
  }, [socket, setupLocalMedia, createPeerConnection]);

  // Dynamic Resolution Switcher (Auto, 1080p, 720p, 480p)
  const changeResolution = useCallback(async (newRes: CameraResolutionMode) => {
    setResolution(newRes);
    resolutionRef.current = newRes;
    try {
      localStorage.setItem('kapsapp_camera_resolution', newRes);
    } catch (e) {}

    // If camera is currently active and not sharing screen, dynamically update constraints and stream
    if (!isVideoOffRef.current && !isScreenSharingRef.current) {
      const vConstraints = getVideoConstraintsForResolution(newRes, participantCountRef.current);
      const currentCamTrack = originalCameraTrackRef.current;

      let updatedTrack: MediaStreamTrack | null = null;
      let needsNewTrack = false;

      if (currentCamTrack && currentCamTrack.readyState === 'live') {
        try {
          await currentCamTrack.applyConstraints({ ...vConstraints, facingMode: cameraFacingModeRef.current });
          updatedTrack = currentCamTrack;
        } catch (applyErr) {
          console.warn('[WebRTC] applyConstraints failed, requesting fresh camera stream:', applyErr);
          needsNewTrack = true;
        }
      } else {
        needsNewTrack = true;
      }

      if (needsNewTrack) {
        try {
          const freshCamStream = await navigator.mediaDevices.getUserMedia({
            video: { ...vConstraints, facingMode: cameraFacingModeRef.current }
          });
          const freshTrack = freshCamStream.getVideoTracks()[0];
          if (freshTrack) {
            if (currentCamTrack) {
              try { currentCamTrack.stop(); } catch (e) {}
            }
            originalCameraTrackRef.current = freshTrack;
            updatedTrack = freshTrack;

            if (localStreamRef.current) {
              const oldTracks = localStreamRef.current.getVideoTracks();
              oldTracks.forEach((t) => localStreamRef.current?.removeTrack(t));
              localStreamRef.current.addTrack(freshTrack);
              setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
            }
          }
        } catch (camErr) {
          console.warn('[WebRTC] Could not re-acquire camera stream with new resolution:', camErr);
        }
      }

      // Update video senders and bitrate limit on all active peer connections
      if (updatedTrack) {
        for (const [sId, pc] of peerConnectionsRef.current.entries()) {
          const senders = pc.getSenders();
          const videoSender = cameraSendersRef.current.get([...peerConnectionsRef.current].find(([, connection]) => connection === pc)?.[0] || '');
          if (videoSender) {
            if (needsNewTrack) {
              await videoSender.replaceTrack(updatedTrack).catch(() => {});
            }
            await applySenderBitrateLimit(videoSender, participantCountRef.current, newRes);
          }


        }
      }
    }
  }, [socket]);

  // Dynamic Noise Suppression Switcher (Off, Standard, High AI Filter)
  const changeNoiseSuppression = useCallback(async (newLevel: NoiseSuppressionMode) => {
    setNoiseSuppressionLevel(newLevel);
    noiseSuppressionLevelRef.current = newLevel;
    try {
      localStorage.setItem('kapsapp_noise_suppression', newLevel);
    } catch (e) {}

    const micTrack = originalMicTrackRef.current;
    if (!micTrack) return;

    // Apply native constraints to hardware mic track
    const aConstraints = getAudioTrackConstraints(newLevel);
    try {
      await micTrack.applyConstraints(aConstraints);
    } catch (err) {
      console.debug('[WebRTC] applyConstraints on audio track warning:', err);
    }

    // Determine target outgoing audio track
    let targetTrack: MediaStreamTrack = micTrack;
    if (newLevel === 'high') {
      targetTrack = createAudioFilterPipeline(micTrack);
    } else {
      cleanupAudioFilterPipeline();
      targetTrack = micTrack;
    }

    targetTrack.enabled = !isMutedRef.current;

    // Replace audio track across all active peer connections (if not sharing system audio)
    if (!mixedAudioTrackRef.current) {
      for (const [, pc] of peerConnectionsRef.current.entries()) {
        const senders = pc.getSenders();
        const audioSender = senders.find((s) => s.track?.kind === 'audio');
        if (audioSender) {
          await audioSender.replaceTrack(targetTrack).catch(() => {});
        }
      }
    }
  }, [createAudioFilterPipeline, cleanupAudioFilterPipeline]);

  return {
    localStream,
    localScreenStream,
    remoteStreams,
    isMuted,
    isVideoOff,
    isScreenSharing,
    isScreenAudioEnabled,
    isScreenShareSupported,
    isDeafened,
    isSpeakingLocal,
    mediaPermissionError, isScreenSharePaused, screenShareNotice,
    resolution,
    noiseSuppressionLevel,
    audioOutputMode,
    cameraFacingMode,
    cameraZoom,
    cameraZoomRange,
    setupLocalMedia,
    toggleMute,
    toggleVideo,
    toggleDeafen,
    toggleAudioOutputMode,
    toggleCameraFacingMode,
    setCameraZoom,
    startScreenShare,
    stopScreenShare,
    toggleScreenShare,
    changeResolution,
    changeNoiseSuppression,
    cleanupWebRTC,
    initiateOfferToPeer,
    removePeerConnection,
    handleRemoteForceMute,
    handleRemoteForceCameraOff,
    userVolumes,
    setParticipantVolume
  };
}

