
(() => {
  const video = document.querySelector('#watch-video');
  const loading = document.querySelector('#loading');
  const progressLabel = document.querySelector('#video-progress');
  const scene = document.querySelector('#watch-scene');

  const panels = [
    document.querySelector('#panel-1'),
    document.querySelector('#panel-2'),
    document.querySelector('#panel-3'),
    document.querySelector('#panel-4')
  ];

  if (!video || !scene || !window.gsap || !window.ScrollTrigger) {
    if (loading) {
      loading.textContent = 'Could not initialize the scroll animation.';
    }
    return;
  }

  gsap.registerPlugin(ScrollTrigger);

  const formatTime = (seconds) => {
    const safeSeconds = Math.max(0, seconds || 0);
    const minutes = Math.floor(safeSeconds / 60).toString().padStart(2, '0');
    const remaining = Math.floor(safeSeconds % 60).toString().padStart(2, '0');

    return `${minutes}:${remaining}`;
  };

  let animationTimeline;

  function setupScrollAnimation() {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;

    video.pause();
    video.currentTime = 0;

    loading?.classList.add('hidden');

    animationTimeline?.scrollTrigger?.kill();
    animationTimeline?.kill();

    // Set the initial panel states.
    panels.forEach((panel, index) => {
      if (!panel) return;

      gsap.set(panel, {
        autoAlpha: index === 0 ? 1 : 0,
        y: index === 0 ? 0 : 30
      });
    });

    // Create one timeline for the video and text panels.
    animationTimeline = gsap.timeline({
      scrollTrigger: {
        trigger: scene,
        start: 'top top',
        end: 'bottom bottom',
        scrub: 0.5,
        invalidateOnRefresh: true
      }
    });

    // Control video playback using scroll progress.
    animationTimeline.to(video, {
      currentTime: video.duration,
      duration: 1,
      ease: 'none',
      onUpdate: () => {
        if (progressLabel) {
          progressLabel.textContent = formatTime(video.currentTime);
        }
      }
    }, 0);

    // Animate the story panels.
    panels.forEach((panel, index) => {
      if (!panel) return;

      const position = index * 0.25;

      if (index > 0) {
        const previousPanel = panels[index - 1];

        if (previousPanel) {
          animationTimeline.to(previousPanel, {
            autoAlpha: 0,
            y: -30,
            duration: 0.08,
            ease: 'none'
          }, position);
        }
      }

      animationTimeline.to(panel, {
        autoAlpha: 1,
        y: 0,
        duration: 0.08,
        ease: 'none'
      }, position + (index === 0 ? 0 : 0.02));
    });

    ScrollTrigger.refresh();
  }

  video.addEventListener('loadedmetadata', setupScrollAnimation, {
    once: true
  });

  video.addEventListener('error', () => {
    if (loading) {
      loading.textContent = 'Video could not be loaded. Check that assets/watch.mp4 exists.';
    }
  });

  if (video.readyState >= 1) {
    setupScrollAnimation();
  }
})();
