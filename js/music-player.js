(() => {
    const player = document.getElementById('soundtrack-player');
    const status = document.getElementById('music-status');
    const title = document.getElementById('music-title');
    const artist = document.getElementById('music-artist');
    const playButton = document.getElementById('music-play');
    const expandButton = document.getElementById('music-expand');
    const seek = document.getElementById('music-seek');
    const currentTime = document.getElementById('music-current-time');
    const duration = document.getElementById('music-duration');
    const extraControls = document.getElementById('music-player-extra');
    const previousButton = document.getElementById('music-previous');
    const nextButton = document.getElementById('music-next');
    const muteButton = document.getElementById('music-mute');
    const volume = document.getElementById('music-volume');
    const volumeValue = document.getElementById('music-volume-value');

    if (
        !player || !status || !title || !artist || !playButton || !expandButton ||
        !seek || !currentTime || !duration || !extraControls || !previousButton ||
        !nextButton || !muteButton || !volume || !volumeValue
    ) {
        console.error('The soundtrack player could not start because required page elements are missing.');
        return;
    }

    const playlist = [
        {
            title: 'Dust and Starlight',
            artist: 'sadevpahasara49',
            source: 'assets/music/Dust and Starlight.mp3'
        }
    ];

    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = Number(volume.value);

    let activeTrack = 0;
    let rememberedVolume = audio.volume;
    let isExpanded = !window.matchMedia('(max-width: 768px)').matches;

    function formatTime(value) {
        if (!Number.isFinite(value) || value < 0) {
            return '--:--';
        }

        const wholeSeconds = Math.floor(value);
        const minutes = Math.floor(wholeSeconds / 60);
        const seconds = String(wholeSeconds % 60).padStart(2, '0');
        return `${minutes}:${seconds}`;
    }

    function setStatus(message, hasError) {
        status.textContent = message;
        player.classList.toggle('has-error', Boolean(hasError));
    }

    function updatePlayButton() {
        const isPlaying = !audio.paused;
        player.classList.toggle('is-playing', isPlaying);
        playButton.setAttribute('aria-label', isPlaying ? 'Pause soundtrack' : 'Play soundtrack');
        playButton.title = isPlaying ? 'Pause soundtrack' : 'Play soundtrack';
    }

    function updateProgress() {
        const trackDuration = audio.duration;
        const hasDuration = Number.isFinite(trackDuration) && trackDuration > 0;

        if (hasDuration) {
            seek.disabled = false;
            seek.max = String(trackDuration);
            seek.value = String(Math.min(audio.currentTime, trackDuration));
            currentTime.textContent = formatTime(audio.currentTime);
            duration.textContent = formatTime(trackDuration);
            const progress = (audio.currentTime / trackDuration) * 100;
            seek.style.setProperty('--range-progress', `${progress}%`);
        } else {
            seek.disabled = true;
            seek.value = '0';
            seek.style.setProperty('--range-progress', '0%');
            currentTime.textContent = '0:00';
            duration.textContent = '--:--';
        }
    }

    function updateVolumeControls() {
        const muted = audio.muted || audio.volume === 0;
        const percentage = Math.round(audio.volume * 100);

        player.classList.toggle('is-muted', muted);
        muteButton.setAttribute('aria-label', muted ? 'Unmute soundtrack' : 'Mute soundtrack');
        muteButton.title = muted ? 'Unmute soundtrack' : 'Mute soundtrack';
        volume.value = String(audio.volume);
        volumeValue.textContent = muted ? 'OFF' : `${percentage}%`;
        volume.style.setProperty('--range-progress', `${percentage}%`);
    }

    function updateTrackInfo() {
        const track = playlist[activeTrack];
        title.textContent = track.title;
        artist.textContent = track.artist;
    }

    async function startPlayback() {
        if (audio.ended) {
            audio.currentTime = 0;
        }

        try {
            await audio.play();
        } catch (error) {
            setStatus('PLAYBACK UNAVAILABLE', true);
            console.error('Unable to play the soundtrack:', error);
        }
    }

    function loadTrack(index, shouldPlay) {
        activeTrack = (index + playlist.length) % playlist.length;
        const track = playlist[activeTrack];

        audio.pause();
        audio.src = track.source;
        audio.load();
        updateTrackInfo();
        updateProgress();
        setStatus('SOUNDTRACK READY', false);

        if (shouldPlay) {
            startPlayback();
        }
    }

    function changeTrack(direction) {
        const nextTrack = (activeTrack + direction + playlist.length) % playlist.length;
        const wasPlaying = !audio.paused;

        if (nextTrack === activeTrack) {
            audio.currentTime = 0;
            updateProgress();
            if (wasPlaying) {
                startPlayback();
            } else {
                setStatus('TRACK RESTARTED', false);
            }
            return;
        }

        loadTrack(nextTrack, wasPlaying);
    }

    function setExpanded(expanded) {
        isExpanded = expanded;
        expandButton.setAttribute('aria-expanded', String(expanded));
        expandButton.setAttribute('aria-label', expanded ? 'Collapse music player' : 'Expand music player');
        expandButton.title = expanded ? 'Collapse player' : 'Expand player';

        const gsap = window.gsap;
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        if (!gsap || reducedMotion) {
            player.classList.toggle('is-expanded', expanded);
            extraControls.style.height = expanded ? 'auto' : '0px';
            extraControls.style.opacity = expanded ? '1' : '0';
            extraControls.style.visibility = expanded ? 'visible' : 'hidden';
            return;
        }

        gsap.killTweensOf(extraControls);
        const startHeight = extraControls.getBoundingClientRect().height;

        if (expanded) {
            player.classList.add('is-expanded');
            extraControls.style.visibility = 'visible';
            extraControls.style.overflow = 'hidden';
            extraControls.style.height = `${startHeight}px`;
            extraControls.style.opacity = '0';
            const targetHeight = extraControls.scrollHeight;

            gsap.to(extraControls, {
                height: targetHeight,
                autoAlpha: 1,
                duration: 0.3,
                ease: 'power2.out',
                onComplete: () => gsap.set(extraControls, { clearProps: 'height,opacity,visibility,overflow' })
            });
            return;
        }

        gsap.to(extraControls, {
            height: 0,
            autoAlpha: 0,
            duration: 0.25,
            ease: 'power2.inOut',
            onComplete: () => {
                player.classList.remove('is-expanded');
                gsap.set(extraControls, { clearProps: 'height,opacity,visibility,overflow' });
            }
        });
    }

    function revealPlayer() {
        const gsap = window.gsap;
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        if (gsap && !reducedMotion) {
            gsap.fromTo(
                player,
                { autoAlpha: 0, y: 14 },
                { autoAlpha: 1, y: 0, duration: 0.55, delay: 0.12, ease: 'power2.out' }
            );
        } else if (gsap) {
            gsap.set(player, { autoAlpha: 1, y: 0 });
        }
    }

    playButton.addEventListener('click', () => {
        if (audio.paused) {
            startPlayback();
        } else {
            audio.pause();
        }
    });

    expandButton.addEventListener('click', () => setExpanded(!isExpanded));
    previousButton.addEventListener('click', () => changeTrack(-1));
    nextButton.addEventListener('click', () => changeTrack(1));

    muteButton.addEventListener('click', () => {
        if (audio.muted || audio.volume === 0) {
            if (audio.volume === 0) {
                audio.volume = rememberedVolume || 0.7;
            }
            audio.muted = false;
        } else {
            rememberedVolume = audio.volume;
            audio.muted = true;
        }
        updateVolumeControls();
    });

    seek.addEventListener('input', () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
            audio.currentTime = Number(seek.value);
            updateProgress();
        }
    });

    volume.addEventListener('input', () => {
        audio.volume = Number(volume.value);
        if (audio.volume > 0) {
            rememberedVolume = audio.volume;
            audio.muted = false;
        }
        updateVolumeControls();
    });

    audio.addEventListener('loadedmetadata', updateProgress);
    audio.addEventListener('durationchange', updateProgress);
    audio.addEventListener('timeupdate', updateProgress);
    audio.addEventListener('volumechange', updateVolumeControls);
    audio.addEventListener('play', () => {
        updatePlayButton();
        setStatus('NOW PLAYING', false);
    });
    audio.addEventListener('pause', () => {
        updatePlayButton();
        if (!audio.ended && !player.classList.contains('has-error')) {
            setStatus('MUSIC PAUSED', false);
        }
    });
    audio.addEventListener('ended', () => {
        updatePlayButton();
        updateProgress();
        setStatus('TRACK COMPLETE', false);
    });
    audio.addEventListener('error', () => {
        updatePlayButton();
        setStatus('TRACK UNAVAILABLE', true);
        console.error('The soundtrack file could not be loaded:', playlist[activeTrack].source);
    });

    player.classList.toggle('is-expanded', isExpanded);
    expandButton.setAttribute('aria-expanded', String(isExpanded));
    expandButton.setAttribute('aria-label', isExpanded ? 'Collapse music player' : 'Expand music player');
    expandButton.title = isExpanded ? 'Collapse player' : 'Expand player';
    updateTrackInfo();
    updatePlayButton();
    updateProgress();
    updateVolumeControls();
    loadTrack(activeTrack, false);

    if (document.documentElement.classList.contains('preloader-active')) {
        window.addEventListener('rdr2:preloader-complete', revealPlayer, { once: true });
    } else {
        revealPlayer();
    }
})();
