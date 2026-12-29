/**
 * Unified Media Player supporting both YouTube IFrame API and local MP3/M4A audio.
 */

let ytApiPromise = null;

function loadYouTubeIframeAPI() {
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    if (window.YT && window.YT.Player) {
      resolve(window.YT);
      return;
    }
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevCallback === 'function') prevCallback();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

export class StudioPlayer {
  constructor({ ytContainerId, audioEl, onStateChange, onError, onReady }) {
    this.ytContainerId = ytContainerId;
    this.audioEl = audioEl;
    this.onStateChange = onStateChange || (() => {});
    this.onError = onError || (() => {});
    this.onReady = onReady || (() => {});

    this.mode = 'youtube'; // 'youtube' | 'local'
    this.ytPlayer = null;
    this.ytReady = false;
    this.pendingVideoId = null;
    this.currentVideoId = null;
    this.playbackRate = 1.0;
    this.isPlaying = false;
    this.localObjectUrl = null;
    this.localFileName = '';

    this._bindAudioEvents();
  }

  _bindAudioEvents() {
    this.audioEl.addEventListener('play', () => {
      if (this.mode === 'local') {
        this.isPlaying = true;
        this.onStateChange({ isPlaying: true });
      }
    });
    this.audioEl.addEventListener('pause', () => {
      if (this.mode === 'local') {
        this.isPlaying = false;
        this.onStateChange({ isPlaying: false });
      }
    });
    this.audioEl.addEventListener('ended', () => {
      if (this.mode === 'local') {
        this.isPlaying = false;
        this.onStateChange({ isPlaying: false });
      }
    });
    this.audioEl.addEventListener('loadedmetadata', () => {
      if (this.mode === 'local') {
        this.audioEl.playbackRate = this.playbackRate;
        this.onReady({ mode: 'local', duration: this.audioEl.duration });
      }
    });
  }

  async initYouTube(videoId, startAt = 0) {
    this.currentVideoId = videoId;
    this.pendingVideoId = videoId;

    const YT = await loadYouTubeIframeAPI();
    if (this.ytPlayer) {
      if (this.ytReady) {
        this.ytPlayer.cueVideoById({ videoId, startSeconds: startAt });
        this.ytPlayer.setPlaybackRate(this.playbackRate);
      }
      return;
    }

    this.ytPlayer = new YT.Player(this.ytContainerId, {
      videoId,
      width: '100%',
      height: '100%',
      playerVars: {
        start: Math.floor(startAt) || undefined,
        rel: 0,
        modestbranding: 1,
        playsinline: 1,
        origin: window.location.origin,
      },
      events: {
        onReady: () => {
          this.ytReady = true;
          if (this.pendingVideoId && this.pendingVideoId !== videoId) {
            this.ytPlayer.cueVideoById({
              videoId: this.pendingVideoId,
              startSeconds: this.pendingStartAt || 0,
            });
          }
          this.ytPlayer.setPlaybackRate(this.playbackRate);
          this.onReady({ mode: 'youtube', duration: this.getDuration() });
        },
        onStateChange: (event) => {
          if (this.mode !== 'youtube') return;
          const playing = event.data === YT.PlayerState.PLAYING;
          this.isPlaying = playing;
          if (playing) {
            // Re-apply playback rate in case YouTube reset it on video switch
            this.ytPlayer.setPlaybackRate(this.playbackRate);
          }
          this.onStateChange({ isPlaying: playing, ytState: event.data });
        },
        onError: (event) => {
          this.onError({
            mode: 'youtube',
            code: event.data,
            videoId: this.currentVideoId,
          });
        },
      },
    });
  }

  setMode(mode) {
    if (this.mode === mode) return;
    this.pause();
    this.mode = mode;
    this.isPlaying = false;
    this.onStateChange({ isPlaying: false });
  }

  loadYouTubeVideo(videoId, startAt = 0) {
    this.currentVideoId = videoId;
    this.pendingVideoId = videoId;
    this.pendingStartAt = startAt;
    if (this.ytPlayer && this.ytReady) {
      this.ytPlayer.cueVideoById({ videoId, startSeconds: startAt });
      this.ytPlayer.setPlaybackRate(this.playbackRate);
      this.isPlaying = false;
      this.onStateChange({ isPlaying: false });
    } else {
      this.initYouTube(videoId, startAt);
    }
  }

  loadLocalFile(file) {
    if (this.localObjectUrl) {
      URL.revokeObjectURL(this.localObjectUrl);
    }
    this.localObjectUrl = URL.createObjectURL(file);
    this.localFileName = file.name;
    this.audioEl.src = this.localObjectUrl;
    this.audioEl.playbackRate = this.playbackRate;
    this.audioEl.load();
    this.setMode('local');
  }

  play() {
    if (this.mode === 'local') {
      if (!this.audioEl.src) return;
      this.audioEl.playbackRate = this.playbackRate;
      this.audioEl.play().catch(() => {});
    } else if (this.ytPlayer && this.ytReady) {
      this.ytPlayer.playVideo();
    }
  }

  pause() {
    if (this.mode === 'local') {
      this.audioEl.pause();
    } else if (this.ytPlayer && this.ytReady && typeof this.ytPlayer.pauseVideo === 'function') {
      this.ytPlayer.pauseVideo();
    }
  }

  togglePlay() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  seekTo(seconds) {
    const clamped = Math.max(0, seconds);
    if (this.mode === 'local') {
      if (Number.isFinite(this.audioEl.duration)) {
        this.audioEl.currentTime = Math.min(clamped, this.audioEl.duration);
      } else {
        this.audioEl.currentTime = clamped;
      }
    } else if (this.ytPlayer && this.ytReady && typeof this.ytPlayer.seekTo === 'function') {
      this.ytPlayer.seekTo(clamped, true);
    }
  }

  seekBy(deltaSeconds) {
    this.seekTo(this.getCurrentTime() + deltaSeconds);
  }

  setPlaybackRate(rate) {
    const clamped = Math.min(1.0, Math.max(0.5, Number(rate) || 1.0));
    this.playbackRate = clamped;
    this.audioEl.playbackRate = clamped;
    if (this.ytPlayer && this.ytReady && typeof this.ytPlayer.setPlaybackRate === 'function') {
      this.ytPlayer.setPlaybackRate(clamped);
    }
    return clamped;
  }

  getCurrentTime() {
    if (this.mode === 'local') {
      return Number.isFinite(this.audioEl.currentTime) ? this.audioEl.currentTime : 0;
    }
    if (this.ytPlayer && this.ytReady && typeof this.ytPlayer.getCurrentTime === 'function') {
      const t = this.ytPlayer.getCurrentTime();
      return Number.isFinite(t) ? t : 0;
    }
    return 0;
  }

  getDuration() {
    if (this.mode === 'local') {
      return Number.isFinite(this.audioEl.duration) ? this.audioEl.duration : 0;
    }
    if (this.ytPlayer && this.ytReady && typeof this.ytPlayer.getDuration === 'function') {
      const d = this.ytPlayer.getDuration();
      return Number.isFinite(d) ? d : 0;
    }
    return 0;
  }
}
