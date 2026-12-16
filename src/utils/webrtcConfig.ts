/**
 * WebRTC Configuration & Adaptive Optimization Utility
 * Tuned for smooth multi-party rooms, ideal device compatibility, and zero-black-screen reliability.
 */

export const MAX_ROOM_USERS = 20;
export const SCREEN_SHARE_MAX_BITRATE = 6_000_000;
export const OPUS_MAX_BITRATE = 128_000;
export type ScreenShareFps = 30 | 60;

const screenCaptureFps = new WeakMap<MediaStreamTrack, ScreenShareFps>();

export function getScreenShareProfile(track: MediaStreamTrack) {
  const maxFramerate = screenCaptureFps.get(track) ?? 30;
  return {
    maxFramerate,
    maxBitrate: maxFramerate === 60 ? SCREEN_SHARE_MAX_BITRATE : 3_500_000,
    degradationPreference: maxFramerate === 60
      ? 'maintain-framerate' as const
      : 'maintain-resolution' as const,
  };
}

export const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ],
  iceCandidatePoolSize: 10,
  bundlePolicy: 'max-bundle',
  rtcpMuxPolicy: 'require'
};

export type AudioOutputMode = 'speaker' | 'earpiece';
export type CameraResolutionMode = 'auto' | '1080p' | '720p' | '480p';
export type NoiseSuppressionMode = 'off' | 'standard' | 'high';
export type VideoAspectRatioMode = 'auto' | 'landscape' | 'portrait';
export type VideoFitMode = 'cover' | 'contain';

/**
 * Audio Media Constraints with Hardware AEC, AGC, and disabled browser-side double suppression
 */
export const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: { ideal: true },
  noiseSuppression: { ideal: true },
  autoGainControl: { ideal: true },
  // @ts-ignore
  googEchoCancellation: { ideal: true },
  // @ts-ignore
  googAutoGainControl: { ideal: true },
  // @ts-ignore
  googNoiseSuppression: { ideal: true },
  // @ts-ignore
  googHighpassFilter: { ideal: true },
  channelCount: { ideal: 2 }, // Stereo support
  sampleRate: { ideal: 48000 },
  sampleSize: { ideal: 16 }
};

/**
 * Flexible Camera & Audio Constraints with High Quality (1080p/30-60fps)
 */
export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: {
    width: { ideal: 1920, max: 1920 },
    height: { ideal: 1080, max: 1080 },
    frameRate: { ideal: 30, max: 60 },
    facingMode: 'user'
  },
  audio: AUDIO_CONSTRAINTS
};

/**
 * Audio Track constraints generator based on selected noise suppression level
 */
export function getAudioTrackConstraints(mode: NoiseSuppressionMode = 'standard'): MediaTrackConstraints {
  return {
    echoCancellation: { ideal: true },
    noiseSuppression: { ideal: mode !== 'off' },
    autoGainControl: { ideal: true },
    // @ts-ignore
    googEchoCancellation: { ideal: true },
    // @ts-ignore
    googAutoGainControl: { ideal: true },
    // @ts-ignore
    googNoiseSuppression: { ideal: false },
    // @ts-ignore
    googHighpassFilter: { ideal: true },
    sampleRate: { ideal: 48000 },
    channelCount: { ideal: 2 }
  };
}

/**
 * Adaptive Video Constraints based on active participant count
 */
export function getVideoConstraints(participantCount: number = 1): MediaTrackConstraints {
  if (participantCount > 10) {
    // Preserve a detailed source; per-link bitrate adapts to upload capacity.
    return {
      width: { ideal: 960 },
      height: { ideal: 540 },
      frameRate: { ideal: 24, max: 24 },
      facingMode: 'user'
    };
  } else if (participantCount > 4) {
    // Medium rooms retain a 720p source instead of being forced to 360p.
    return {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30, max: 30 },
      facingMode: 'user'
    };
  }

  // Small rooms request Full HD; the camera can choose the closest supported mode.
  return {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 30, max: 30 },
    facingMode: 'user'
  };
}

/**
 * Video constraints tailored to explicit user resolution choice or auto-adaptation
 */
export function getVideoConstraintsForResolution(
  resolution: CameraResolutionMode = 'auto',
  participantCount: number = 1
): MediaTrackConstraints {
  if (resolution === '1080p') {
    return {
      width: { ideal: 1920, max: 1920 },
      height: { ideal: 1080, max: 1080 },
      frameRate: { ideal: 30, max: 30 },
      facingMode: 'user'
    };
  }

  if (resolution === '720p') {
    return {
      width: { ideal: 1280, max: 1280 },
      height: { ideal: 720, max: 720 },
      frameRate: { ideal: 30, max: 30 },
      facingMode: 'user'
    };
  }

  if (resolution === '480p') {
    return {
      width: { ideal: 640, max: 640 },
      height: { ideal: 480, max: 480 },
      frameRate: { ideal: 24, max: 24 },
      facingMode: 'user'
    };
  }

  // Auto
  return getVideoConstraints(participantCount);
}

/**
 * Helper to check if current client is a mobile or tablet browser
 */
export function isMobileOrTablet(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isMobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isIpadOS = typeof navigator.platform === 'string' &&
    navigator.platform === 'MacIntel' &&
    (navigator.maxTouchPoints || 0) > 1;
  return isMobileUa || isIpadOS;
}

/**
 * Universal detector for Screen Sharing capability across all platforms (Mobile, Tablet, Desktop).
 */
export function checkCanScreenShare(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return Boolean(
    navigator.mediaDevices && 
    typeof navigator.mediaDevices.getDisplayMedia === 'function'
  );
}

/**
 * Universal Native Screen Capture Engine (Zero-Constraint Progressive Fallback)
 * Directly triggers native display media without complex constraints, popups or blocking alerts.
 * Exclusively captures the system screen (NEVER falls back to camera).
 */
/** Exclude call playback while preserving the selected content's audio. */
export function screenAudioOptions(withAudio: boolean, canRestrictOwnAudio: boolean) {
  return {
    audio: withAudio ? {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      restrictOwnAudio: { ideal: true },
      suppressLocalAudioPlayback: false
    } : false,
    // Without own-document exclusion, whole-system capture includes remote voices.
    systemAudio: withAudio && canRestrictOwnAudio ? 'include' : 'exclude',
    windowAudio: withAudio ? 'window' : 'exclude',
    selfBrowserSurface: 'exclude',
    preferCurrentTab: false
  };
}

export async function requestScreenStream(withAudio = false, targetFps: ScreenShareFps = 30): Promise<MediaStream | null> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return null;
  }

  let stream: MediaStream | null = null;

  // Request up to 1080p at 60 fps while allowing lower capture settings.
  const displayConstraints = {
    video: {
      width: { ideal: 1920, max: 1920 },
      height: { ideal: 1080, max: 1080 },
      frameRate: { ideal: targetFps, max: targetFps },
      // @ts-ignore
      cursor: 'always'
    },
    ...screenAudioOptions(withAudio, Boolean((navigator.mediaDevices?.getSupportedConstraints?.() as any)?.restrictOwnAudio))
  };

  try {
    if (navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
      stream = await navigator.mediaDevices.getDisplayMedia(displayConstraints as DisplayMediaStreamOptions);
    }
  } catch (err1: any) {
    console.warn('[ScreenShare] Preferred capture settings failed:', err1?.name, err1?.message);
    
    // Relax video constraints before falling back to silent capture.
    if (err1?.name !== 'NotAllowedError' && err1?.name !== 'AbortError') {
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          ...screenAudioOptions(withAudio, false)
        } as DisplayMediaStreamOptions);
      } catch (err2) {
        if (err2 instanceof DOMException && (err2.name === 'NotAllowedError' || err2.name === 'AbortError')) return null;
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true } as DisplayMediaStreamOptions);
        } catch (err3) {
          console.warn('[ScreenShare] Fallback failed:', err3);
        }
      }
    }
  }

  if (stream) {
    const vTrack = stream.getVideoTracks()[0];
    if (!vTrack || vTrack.readyState !== 'live') {
      stream.getTracks().forEach(track => track.stop());
      return null;
    }
    screenCaptureFps.set(vTrack, targetFps);
    try {
      vTrack.contentHint = targetFps === 60 ? 'motion' : 'detail';
    } catch {}
    try {
      await vTrack.applyConstraints({ frameRate: { ideal: targetFps, max: targetFps } });
    } catch (error) {
      console.debug('[ScreenShare] Using browser capture settings:', error);
    }
    if (vTrack.readyState !== 'live') {
      stream.getTracks().forEach(track => track.stop());
      return null;
    }
  }

  return stream;
}

/**
 * Helper to check if current client is a mobile device (alias for backward compatibility)
 */
export function isMobileBrowser(): boolean {
  return isMobileOrTablet();
}

/**
 * Apply bandwidth / bitrate clamping on RTCRtpSender.
 */
export function getCameraSendProfile(resolution: CameraResolutionMode = 'auto', participants = 1) {
  if (resolution === '1080p') return { maxBitrate: 4_000_000, maxFramerate: 30 };
  if (resolution === '720p') return { maxBitrate: 2_500_000, maxFramerate: 30 };
  if (resolution === '480p') return { maxBitrate: 1_200_000, maxFramerate: 24 };
  if (participants > 10) return { maxBitrate: 1_200_000, maxFramerate: 24 };
  if (participants > 4) return { maxBitrate: 2_500_000, maxFramerate: 30 };
  return { maxBitrate: 4_000_000, maxFramerate: 30 };
}

export async function applySenderBitrateLimit(
  sender: RTCRtpSender,
  participantCount: number = 1,
  resolution?: CameraResolutionMode,
  isScreenShare: boolean = false
): Promise<void> {
  if (!sender || sender.track?.kind !== 'video') return;

  let targetBitrateBps = 800_000;
  let maxFps = 30;

  if (isScreenShare) {
    const profile = getScreenShareProfile(sender.track);
    targetBitrateBps = profile.maxBitrate;
    maxFps = profile.maxFramerate;
  } else {
    const profile = getCameraSendProfile(resolution, participantCount);
    targetBitrateBps = profile.maxBitrate;
    maxFps = profile.maxFramerate;
  }

  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      return;
    }
    
    params.encodings[0].maxBitrate = targetBitrateBps;
    params.encodings[0].maxFramerate = maxFps;
    if (isScreenShare) {
      params.encodings[0].scaleResolutionDownBy = 1;
      params.degradationPreference = getScreenShareProfile(sender.track).degradationPreference;
    }
    params.encodings[0].priority = isScreenShare ? 'high' : 'medium';
    params.encodings[0].networkPriority = isScreenShare ? 'high' : 'medium';

    await sender.setParameters(params);
  } catch (err) {
    console.debug('Sender bitrate clamp notice:', err);
  }
}

/**
 * Fine-tunes SDP to enforce Opus codec at 64-128 kbps, stereo, with DTX enabled.
 */
export function tuneSdpForAudioOpus(sdp: string): string {
  if (!sdp) return sdp;

  const opusMatch = sdp.match(/a=rtpmap:(\d+) opus\/48000/i);
  if (!opusMatch) return sdp;

  const payloadType = opusMatch[1];
  const fmtpRegex = new RegExp(`a=fmtp:${payloadType} (.*)`, 'i');
  const fmtpMatch = sdp.match(fmtpRegex);

  // High quality Opus parameters
  const opusParams = 'minptime=10;useinbandfec=1;stereo=1;sprop-stereo=1;usedtx=1;maxaveragebitrate=128000';

  if (fmtpMatch) {
    return sdp.replace(fmtpRegex, `a=fmtp:${payloadType} ${opusParams};${fmtpMatch[1]}`);
  } else {
    return sdp.replace(
      opusMatch[0],
      `${opusMatch[0]}\r\na=fmtp:${payloadType} ${opusParams}`
    );
  }
}

