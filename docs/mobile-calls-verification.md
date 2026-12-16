# Mobile and DM calls

The DM call surface now uses a full-screen layout on phones and a wide panel on tablets and desktop. Video occupies the stage, a single active camera uses the whole stage, and the local preview stays in a corner when both cameras are active. Original framing is the default; users can explicitly fill the stage. Incoming calls share the visual design. The answer button stays stationary, controls have touch targets of at least 44 pixels, and keyboard focus stays in the call dialog.

Rear cameras are not mirrored. Front-camera previews mirror only when the captured track reports a front-facing camera. DM calls now offer front/back switching and explicitly signal camera status so turning the camera off removes the remote frame. Room camera selection survives resolution changes. Room controls and headers also adapt to narrow and rotated screens; the leave button remains reachable while the dock scrolls. The app shell reserves horizontal cutout space on phones and tablets.

A lost signaling socket no longer immediately ends a DM call. It gets a two-minute reconnect window, refreshed while the other participant receives actual media. Rooms use the same grace duration and media-based extension. Rejoining restores room membership and control state. DM recovery uses an ICE restart on the existing connection and microphone. Mobile room microphone capture uses browser audio processing directly instead of depending on a suspendable Web Audio graph. Foregrounding retries remote audio playback; duration is calculated from elapsed wall time.

## Verification

- `npm run lint`
- `npm run build`
- `npm run test:calls`: canceled teardown, isolated participant deadlines, replacing deadlines, media refresh, and eventual cleanup.
- `npm run test:calls:browser`: five viewport sizes (320×568, 390×844, 844×390, 768×1024, 1440×900), voice/video layout, fit mode, reachable controls, focus/minimize, and two-peer WebRTC with fake capture devices. Transport uses loopback host ICE in the fixture; it does not verify a public STUN/TURN deployment.
- `npm run test:rooms:browser`: three real peers, all camera directions, two simultaneous displays and capture interruption recovery.
- Existing `tests/mobile-layout.browser.ts`: 126 route/viewport combinations passed, without horizontal overflow or mobile navigation covering the content.

The browser tests use real peer connections and media tracks with fake audio/video devices. The app is used as an installed PWA on Android and iOS. OS media controls now expose the current call, microphone, camera, and hangup actions where the browser supports them. These APIs describe a live call to the OS; they cannot force background execution.

Camera and screen channels are reserved separately during initial negotiation. Answerers bind outgoing tracks to the offered channels instead of creating unused local channels; this fixes one-way camera video. Enabling several cameras or displays simultaneously uses track replacement instead of competing SDP offers. The room test checks three peers, all six camera directions, two simultaneous display streams, camera/display separation, capture mute/unmute, foreground return, and explicit capture termination. A muted display track stays attached; a terminated track is cleaned up while microphone capture remains alive. Restart requires the user to grant display capture again. Synthetic visibility and track events validate application behavior, not real iOS/Android OS policies.

Camera capture requests 1080p/30 in DM and small rooms, 720p/30 in medium rooms, and 540p/24 in large rooms; explicit room resolution choices remain available. Actual capture and transmission depend on hardware, camera permission, upload bandwidth, encoding capacity, and peer count.

Screen capture is feature-detected. Installing a web page on the home screen does not add browser APIs. Some mobile browsers do not expose display capture, and an OS may pause or terminate it when the PWA is backgrounded. An ended display track cannot be restarted silently or bypass the required user gesture. Supported live tracks resume on foreground; paused/ended capture gets a visible status and restart action. Physical-device background/lock-screen validation remains necessary. Sources: [Screen Capture specification](https://www.w3.org/TR/screen-capture/), [Media Session specification](https://www.w3.org/TR/mediasession/).
