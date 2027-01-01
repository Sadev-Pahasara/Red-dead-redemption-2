
(() => {

    const introHero = document.querySelector('.intro-hero');
    const introOverlay = document.querySelector('.intro-overlay');

    if (introHero && introOverlay && 'IntersectionObserver' in window) {
        introOverlay.classList.add('is-fixed');

        const introObserver = new IntersectionObserver((entries) => {
            introOverlay.classList.toggle(
                'is-outside',
                !entries[0].isIntersecting
            );
        });

        introObserver.observe(introHero);
    }

    /* ========================================
       CONFIGURATION
    ======================================== */

    const CONFIG = {
        frameCount: 111,
        framePath: 'assets/frames/frame-',
        frameExtension: '.webp',
        frameDigits: 4,

        // Canvas quality / performance
        maxPixelRatio: 1.5,

        // Scroll smoothing
        scrub: 0.5
    };


    /* ========================================
       ELEMENTS
    ======================================== */

    const canvas = document.querySelector('#watch-canvas');
    const scene = document.querySelector('#watch-scene');
    const stage = canvas?.parentElement;

    const loading = document.querySelector('#loading');

    const progressLabel = document.querySelector('#video-progress');

    const panels = [
        document.querySelector('#panel-1'),
        document.querySelector('#panel-2'),
        document.querySelector('#panel-3'),
        document.querySelector('#panel-4')
    ];


    /* ========================================
       VALIDATION
    ======================================== */

    if (
        !canvas ||
        !scene ||
        !stage ||
        !window.gsap ||
        !window.ScrollTrigger
    ) {
        console.error('Required elements or GSAP are missing.');

        if (loading) {
            loading.textContent =
                'Could not initialize the animation.';
        }

        return;
    }


    /* ========================================
       INITIALIZATION
    ======================================== */

    gsap.registerPlugin(ScrollTrigger);

    ScrollTrigger.config({
        autoRefreshEvents: 'visibilitychange,DOMContentLoaded,load'
    });

    function setupSmoothScrolling() {

        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            return;
        }

        if (typeof window.Lenis !== 'function') {
            console.error('Lenis could not be loaded. Using native scrolling.');
            return;
        }

        const lenis = new window.Lenis({
            lerp: 0.1,
            smoothWheel: true,
            syncTouch: false
        });

        lenis.on('scroll', () => ScrollTrigger.update());

        gsap.ticker.add((time) => {
            lenis.raf(time * 1000);
        });

        gsap.ticker.lagSmoothing(0);

        window.rdr2Lenis = lenis;
        window.dispatchEvent(new Event('rdr2:lenis-ready'));

    }

    if (document.documentElement.classList.contains('preloader-active')) {
        window.addEventListener(
            'rdr2:preloader-complete',
            setupSmoothScrolling,
            { once: true }
        );
    } else {
        setupSmoothScrolling();
    }

    const ctx = canvas.getContext('2d', {
        alpha: false
    });

    const frameCache = new Map();
    const frameRequests = new Map();
    const frameQueue = new Map();
    const failedFrameSet = new Set();
    const completedFrames = new Set();

    const maxCacheFrames = 12;
    const maxConcurrentLoads = 3;
    const maxQueuedFrames = 24;
    const initialPriorityFrameCount = 6;
    const nearbyFrameRadius = 6;

    let loadedCount = 0;
    let activeLoads = 0;
    let backgroundCursor = 1;
    let progressiveLoadingStarted = false;
    let lastRequestedFrame = -1;
    let scrollDirection = 1;

    const state = {
        frame: 0
    };

    let animationTimeline = null;

    let animationReady = false;

    let renderPending = false;
    let lastCanvasWidth = 0;
    let lastCanvasHeight = 0;
    let lastPixelRatio = 0;
    let resizeFrame = null;
    let scrollRefreshTimer = null;


    /* ========================================
       FRAME PATH
    ======================================== */

    function getFramePath(index) {

        const frameNumber = String(index).padStart(
            CONFIG.frameDigits,
            '0'
        );

        return (
            CONFIG.framePath +
            frameNumber +
            CONFIG.frameExtension
        );

    }


    /* ========================================
       LOADING MESSAGE
    ======================================== */

    function updateLoading(loaded, total) {

        if (!loading) return;

        const percentage = Math.round(
            (loaded / total) * 100
        );

        loading.textContent =
            `Loading cinematic frames... ${percentage}%`;

    }


    /* ========================================
       CANVAS RESIZE
    ======================================== */

    function resizeCanvas() {

        const pixelRatio = Math.min(
            window.devicePixelRatio || 1,
            CONFIG.maxPixelRatio
        );

        const { width, height } = stage.getBoundingClientRect();
        const stageSizeChanged =
            width !== lastCanvasWidth ||
            height !== lastCanvasHeight;
        const canvasWidth = Math.round(width * pixelRatio);
        const canvasHeight = Math.round(height * pixelRatio);

        lastCanvasWidth = width;
        lastCanvasHeight = height;

        if (
            canvas.width === canvasWidth &&
            canvas.height === canvasHeight &&
            lastPixelRatio === pixelRatio
        ) {
            return stageSizeChanged;
        }

        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
        lastPixelRatio = pixelRatio;

        canvas.style.width = '100%';
        canvas.style.height = '100%';

        ctx.setTransform(
            pixelRatio,
            0,
            0,
            pixelRatio,
            0,
            0
        );

        if (animationReady) {
            requestRender();
        }

        return stageSizeChanged;

    }


    function handleViewportResize() {

        if (resizeFrame !== null) return;

        resizeFrame = window.requestAnimationFrame(() => {

            resizeFrame = null;

            const stageSizeChanged = resizeCanvas();

            if (!stageSizeChanged || !animationTimeline) return;

            window.clearTimeout(scrollRefreshTimer);
            scrollRefreshTimer = window.setTimeout(() => {
                scrollRefreshTimer = null;
                ScrollTrigger.refresh();
            }, 150);

        });

    }


    /* ========================================
       RENDER REQUEST
    ======================================== */

    function requestRender() {

        if (renderPending) return;

        renderPending = true;

        requestAnimationFrame(() => {

            renderPending = false;

            renderFrame();

        });

    }


    /* ========================================
       RENDER FRAME
    ======================================== */

    function renderFrame() {

        const frameIndex = Math.max(
            0,
            Math.min(
                CONFIG.frameCount - 1,
                Math.round(state.frame)
            )
        );

        scheduleFrameForScroll(frameIndex);

        const image = getCachedFrame(frameIndex);

        if (
            !image ||
            !image.complete ||
            !image.naturalWidth
        ) {
            return;
        }

        const { width: canvasWidth, height: canvasHeight } =
            canvas.getBoundingClientRect();

        const imageWidth = image.naturalWidth;
        const imageHeight = image.naturalHeight;


        // COVER SCALE

        const scale = Math.max(
            canvasWidth / imageWidth,
            canvasHeight / imageHeight
        );

        const drawWidth = imageWidth * scale;
        const drawHeight = imageHeight * scale;


        // CENTER IMAGE

        const x = (canvasWidth - drawWidth) / 2;
        const y = (canvasHeight - drawHeight) / 2;


        // CLEAR CANVAS

        ctx.clearRect(
            0,
            0,
            canvasWidth,
            canvasHeight
        );


        // DRAW IMAGE

        ctx.drawImage(
            image,
            x,
            y,
            drawWidth,
            drawHeight
        );


        // UPDATE FRAME PROGRESS

        if (progressLabel) {

            const currentFrame = String(
                frameIndex + 1
            ).padStart(4, '0');

            progressLabel.textContent =
                `FRAME ${currentFrame}`;

        }

    }


    /* ========================================
       PROGRESSIVE FRAME LOADING
    ======================================== */

    function getCachedFrame(index) {

        const image = frameCache.get(index);

        if (!image) return null;

        frameCache.delete(index);
        frameCache.set(index, image);

        return image;

    }


    function cacheFrame(index, image) {

        if (frameCache.has(index)) {
            frameCache.delete(index);
        } else if (frameCache.size >= maxCacheFrames) {
            const oldestIndex = frameCache.keys().next().value;
            frameCache.delete(oldestIndex);
        }

        frameCache.set(index, image);

    }


    function updateCompletedFrame(index) {

        if (completedFrames.has(index)) return;

        completedFrames.add(index);
        loadedCount++;

        updateLoading(
            loadedCount,
            CONFIG.frameCount
        );

    }


    function resolveFrameRequest(index, loaded) {

        const request = frameRequests.get(index);

        if (!request) return;

        frameRequests.delete(index);
        request.resolve(loaded);

    }


    function startFrameLoad(index) {

        const request = frameRequests.get(index);

        if (!request) return;

        activeLoads++;

        const image = new Image();

        image.onload = () => {

            cacheFrame(index, image);
            updateCompletedFrame(index);

            activeLoads--;

            resolveFrameRequest(index, true);

            if (
                animationReady &&
                Math.round(state.frame) === index
            ) {
                requestRender();
            }

            pumpFrameQueue();

        };

        image.onerror = () => {

            failedFrameSet.add(index);
            console.warn(
                `Could not load cinematic frame ${index + 1}.`,
                getFramePath(index + 1)
            );

            updateCompletedFrame(index);

            activeLoads--;

            resolveFrameRequest(index, false);
            pumpFrameQueue();

        };

        image.src = getFramePath(index + 1);

    }


    function getNextQueuedFrame() {

        let nextIndex = null;
        let nextPriority = Infinity;

        frameQueue.forEach((priority, index) => {

            if (priority < nextPriority) {
                nextPriority = priority;
                nextIndex = index;
            }

        });

        return nextIndex;

    }


    function queueFrame(index, priority) {

        if (frameQueue.has(index)) {

            const currentPriority = frameQueue.get(index);

            if (priority < currentPriority) {
                frameQueue.set(index, priority);
            }

            return true;

        }

        if (frameQueue.size < maxQueuedFrames) {
            frameQueue.set(index, priority);
            return true;
        }

        let evictedIndex = null;
        let evictedPriority = -Infinity;

        frameQueue.forEach((queuedPriority, queuedIndex) => {

            if (queuedPriority > evictedPriority) {
                evictedPriority = queuedPriority;
                evictedIndex = queuedIndex;
            }

        });

        if (priority >= evictedPriority) {
            return false;
        }

        frameQueue.delete(evictedIndex);

        const evictedRequest = frameRequests.get(evictedIndex);

        if (evictedRequest) {
            frameRequests.delete(evictedIndex);
            evictedRequest.resolve(false);
        }

        frameQueue.set(index, priority);
        return true;

    }


    function pumpFrameQueue() {

        while (activeLoads < maxConcurrentLoads) {

            let nextIndex = getNextQueuedFrame();

            if (nextIndex === null && progressiveLoadingStarted) {

                while (
                    backgroundCursor < CONFIG.frameCount &&
                    frameCache.has(backgroundCursor)
                ) {
                    backgroundCursor++;
                }

                if (
                    backgroundCursor < CONFIG.frameCount &&
                    !frameRequests.has(backgroundCursor) &&
                    !failedFrameSet.has(backgroundCursor)
                ) {
                    const backgroundIndex = backgroundCursor;
                    backgroundCursor++;
                    loadFrame(
                        backgroundIndex,
                        1000 + backgroundIndex
                    );
                    continue;
                }

            }

            if (nextIndex === null) break;

            frameQueue.delete(nextIndex);
            startFrameLoad(nextIndex);

        }

    }


    function loadFrame(index, priority = 0) {

        if (frameCache.has(index)) {
            getCachedFrame(index);
            return Promise.resolve(true);
        }

        if (failedFrameSet.has(index)) {
            return Promise.resolve(false);
        }

        const existingRequest = frameRequests.get(index);

        if (existingRequest) {

            if (frameQueue.has(index)) {

                const currentPriority = frameQueue.get(index);

                if (priority < currentPriority) {
                    frameQueue.set(index, priority);
                }

            }

            return existingRequest.promise;

        }

        let resolveRequest;

        const promise = new Promise((resolve) => {
            resolveRequest = resolve;
        });

        frameRequests.set(index, {
            promise,
            resolve: resolveRequest
        });

        if (!queueFrame(index, priority)) {
            resolveFrameRequest(index, false);
        } else {
            pumpFrameQueue();
        }

        return promise;

    }


    function scheduleFrameForScroll(frameIndex) {

        if (lastRequestedFrame >= 0) {
            scrollDirection =
                frameIndex >= lastRequestedFrame ? 1 : -1;
        }

        lastRequestedFrame = frameIndex;

        loadFrame(frameIndex, 0);

        for (
            let distance = 1;
            distance <= nearbyFrameRadius;
            distance++
        ) {

            const forwardIndex = frameIndex + distance;
            const backwardIndex = frameIndex - distance;

            const forwardPriority =
                scrollDirection >= 0
                    ? distance
                    : nearbyFrameRadius + distance;

            const backwardPriority =
                scrollDirection < 0
                    ? distance
                    : nearbyFrameRadius + distance;

            if (forwardIndex < CONFIG.frameCount) {
                loadFrame(forwardIndex, forwardPriority);
            }

            if (backwardIndex >= 0) {
                loadFrame(backwardIndex, backwardPriority);
            }

        }

    }


    async function preloadRemainingFrames() {

        if (progressiveLoadingStarted) return;

        progressiveLoadingStarted = true;

        for (
            let index = 1;
            index < initialPriorityFrameCount;
            index++
        ) {
            loadFrame(index, index);
        }

        backgroundCursor = initialPriorityFrameCount;
        pumpFrameQueue();

    }


    function signalEssentialAssetsReady(frameLoaded) {

        window.dispatchEvent(new CustomEvent(
            'rdr2:essential-assets-ready',
            {
                detail: {
                    loaded: 1,
                    total: 1,
                    failed: frameLoaded ? 0 : 1
                }
            }
        ));

    }


    /* ========================================
       STORY PANEL INITIALIZATION
    ======================================== */

    function setupPanels() {

        panels.forEach((panel, index) => {

            if (!panel) return;

            gsap.set(panel, {

                autoAlpha: index === 0 ? 1 : 0,

                yPercent: -50,

                y: index === 0 ? 0 : 30

            });

        });

    }


    /* ========================================
       SCROLL ANIMATION
    ======================================== */

    function setupScrollAnimation() {

        setupPanels();


        // CREATE TIMELINE

        animationTimeline = gsap.timeline({

            scrollTrigger: {

                trigger: scene,

                start: 'top top',

                end: 'bottom bottom',

                scrub: CONFIG.scrub,

                invalidateOnRefresh: true

            }

        });


        // FRAME ANIMATION

        animationTimeline.to(state, {

            frame: CONFIG.frameCount - 1,

            duration: 1,

            ease: 'none',

            onUpdate: requestRender

        }, 0);


        // STORY PANEL TIMING

        const panelPositions = [
            0,
            0.25,
            0.50,
            0.75
        ];


        panels.forEach((panel, index) => {

            if (!panel || index === 0) return;

            const previousPanel = panels[index - 1];

            const position = panelPositions[index];


            // HIDE PREVIOUS PANEL

            if (previousPanel) {

                animationTimeline.to(previousPanel, {

                    autoAlpha: 0,

                    y: -30,

                    duration: 0.07,

                    ease: 'none'

                }, position - 0.02);

            }


            // SHOW CURRENT PANEL

            animationTimeline.to(panel, {

                autoAlpha: 1,

                y: 0,

                duration: 0.07,

                ease: 'none'

            }, position);

        });


        // REFRESH SCROLL TRIGGER

        ScrollTrigger.refresh();

    }


    /* ========================================
       INITIALIZE EXPERIENCE
    ======================================== */

    async function init() {

        console.log(
            'Initializing RDR2 cinematic experience...'
        );

        resizeCanvas();

        try {

            const firstFrameLoaded = await loadFrame(0);

            animationReady = true;
            state.frame = 0;
            renderFrame();

            loading?.classList.add('hidden');

            setupScrollAnimation();
            signalEssentialAssetsReady(firstFrameLoaded);

            console.log('RDR2 scroll animation is ready.');

            preloadRemainingFrames().catch((error) => {
                console.error('Cinematic frame loading failed.', error);
            });

        } catch (error) {

            console.error('Could not initialize the cinematic animation.', error);

            if (loading) {
                loading.classList.remove('hidden');
                loading.textContent =
                    'Frame loading failed. Check your assets/frames folder.';
            }

            signalEssentialAssetsReady(false);

        }

    }


    /* ========================================
       EVENT LISTENERS
    ======================================== */

    window.addEventListener(
        'resize',
        handleViewportResize
    );

    const stageResizeObserver = typeof window.ResizeObserver === 'function'
        ? new window.ResizeObserver(handleViewportResize)
        : null;

    if (stageResizeObserver) {
        stageResizeObserver.observe(stage);
    }


    /* ========================================
       START
    ======================================== */

    init();

})();


/* ========================================
   GALLERY FILTERS
======================================== */

(() => {

    const filters = document.querySelectorAll('.gallery-filter');
    const items = document.querySelectorAll('.gallery-item');

    if (!filters.length || !items.length) return;

    filters.forEach(filter => {

        filter.addEventListener('click', () => {

            const category = filter.dataset.filter;

            // Update active button
            filters.forEach(button => {
                button.classList.remove('active');
            });

            filter.classList.add('active');

            // Filter gallery items
            items.forEach(item => {

                const itemCategory = item.dataset.category;

                const shouldShow =
                    category === 'all' ||
                    itemCategory === category;

                item.classList.toggle(
                    'is-hidden',
                    !shouldShow
                );

            });

            window.requestAnimationFrame(() => {

                if (window.ScrollTrigger) {
                    window.ScrollTrigger.refresh();
                }

            });

        });

    });

})();


/* =====================================
   GALLERY LIGHTBOX
===================================== */

(() => {

    const dialog = document.querySelector('.gallery-lightbox');
    const dialogImage = dialog?.querySelector('img');
    const dialogCaption = dialog?.querySelector(
        '.gallery-lightbox__caption'
    );
    const closeButton = dialog?.querySelector(
        '.gallery-lightbox__close'
    );
    const items = document.querySelectorAll('.gallery-item');

    if (!dialog || !dialogImage || !items.length) return;

    function openLightbox(item) {

        const image = item.querySelector('img');
        const title = item.querySelector(
            '.gallery-overlay h3'
        );

        if (!image) return;

        dialogImage.src = image.currentSrc || image.src;
        dialogImage.alt = image.alt;
        dialogCaption.textContent = title?.textContent || image.alt;

        if (typeof dialog.showModal === 'function') {
            dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }

    }

    function closeLightbox() {

        if (typeof dialog.close === 'function') {
            dialog.close();
        } else {
            dialog.removeAttribute('open');
        }

    }

    items.forEach((item) => {

        item.setAttribute('role', 'button');
        item.setAttribute('tabindex', '0');
        item.setAttribute(
            'aria-label',
            `Expand ${item.querySelector('img')?.alt || 'gallery image'}`
        );

        item.addEventListener('click', () => {
            openLightbox(item);
        });

        item.addEventListener('keydown', (event) => {

            if (event.key !== 'Enter' && event.key !== ' ') return;

            event.preventDefault();
            openLightbox(item);

        });

    });

    closeButton?.addEventListener('click', closeLightbox);

    dialog.addEventListener('click', (event) => {

        if (event.target === dialog) {
            closeLightbox();
        }

    });

})();


/* =====================================
   INTRO HERO ANIMATION
===================================== */

function initIntroHero() {

    if (!window.gsap) return;

    const intro = document.querySelector('.intro-hero');

    if (!intro) return;

    const elements = intro.querySelectorAll(
        '.intro-eyebrow, h1, .intro-description, .intro-explore, .intro-bottom'
    );

    gsap.from(elements, {
        opacity: 0,
        y: 35,
        duration: 1.2,
        stagger: 0.15,
        ease: 'power3.out',
        delay: 0.3
    });

}

initIntroHero();


/* =====================================
   CINEMATIC PARALLAX
===================================== */

function initCinematicParallax() {

    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;

    if (
        !gsap ||
        !ScrollTrigger ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
        return;
    }

    const lowPowerDevice =
        (navigator.hardwareConcurrency &&
            navigator.hardwareConcurrency <= 4) ||
        (navigator.deviceMemory &&
            navigator.deviceMemory <= 4);

    function markParallaxLayer(element) {

        if (!element) return null;

        element.dataset.parallaxLayer = '';
        gsap.set(element, {
            '--parallax-y': '0px'
        });

        return element;

    }

    function wrapParallaxImage(image) {

        if (
            !image ||
            image.parentElement?.classList.contains(
                'parallax-image-wrap'
            )
        ) {
            return image?.parentElement || null;
        }

        const wrapper = document.createElement('div');

        wrapper.className = 'parallax-image-wrap';

        image.parentNode.insertBefore(wrapper, image);
        wrapper.appendChild(image);

        return markParallaxLayer(wrapper);

    }

    function createParallaxTimeline(section, layers) {

        if (!section || !layers.length) return;

        const timeline = gsap.timeline({
            scrollTrigger: {
                trigger: section,
                start: 'top bottom',
                end: 'bottom top',
                scrub: 1,
                invalidateOnRefresh: true
            }
        });

        layers.forEach((layer) => {

            const element = layer.element;

            if (!element) return;

            timeline.fromTo(
                element,
                {
                    '--parallax-y': `${layer.from}px`
                },
                {
                    '--parallax-y': `${layer.to}px`,
                    ease: 'none'
                },
                0
            );

        });

    }

    function setupParallax(intensity) {

        const distance = (baseDistance) =>
            baseDistance * intensity;

        const intro = document.querySelector('.intro-hero');

        createParallaxTimeline(intro, [
            {
                element: markParallaxLayer(
                    document.querySelector('.intro-background')
                ),
                from: distance(22),
                to: distance(-22)
            },
            {
                element: markParallaxLayer(
                    document.querySelector('.intro-content h1')
                ),
                from: distance(-16),
                to: distance(16)
            },
            {
                element: markParallaxLayer(
                    document.querySelector('.intro-bottom')
                ),
                from: distance(12),
                to: distance(-12)
            }
        ]);

        const cinematic = document.querySelector('#watch-scene');

        createParallaxTimeline(cinematic, [
            {
                element: markParallaxLayer(
                    document.querySelector('.video-overlay')
                ),
                from: distance(18),
                to: distance(-18)
            },
            {
                element: markParallaxLayer(
                    document.querySelector('.chapter-label')
                ),
                from: distance(-10),
                to: distance(10)
            },
            {
                element: markParallaxLayer(
                    document.querySelector('.video-caption')
                ),
                from: distance(8),
                to: distance(-8)
            },
            {
                element: markParallaxLayer(
                    document.querySelector('.scroll-indicator')
                ),
                from: distance(-8),
                to: distance(8)
            }
        ]);

        const story = document.querySelector('.story-section');

        createParallaxTimeline(story, [
            {
                element: markParallaxLayer(
                    document.querySelector('.story-background')
                ),
                from: distance(24),
                to: distance(-24)
            },
            {
                element: markParallaxLayer(
                    document.querySelector('.story-heading')
                ),
                from: distance(-18),
                to: distance(18)
            },
            {
                element: markParallaxLayer(
                    document.querySelector('.story-details')
                ),
                from: distance(14),
                to: distance(-14)
            }
        ]);

        const gang = document.querySelector('.gang-section');
        const gangLayers = [
            {
                element: markParallaxLayer(
                    document.querySelector('.gang-header')
                ),
                from: distance(-12),
                to: distance(12)
            },
            {
                element: wrapParallaxImage(
                    document.querySelector('.gang-feature-image img')
                ),
                from: distance(26),
                to: distance(-26)
            },
            {
                element: markParallaxLayer(
                    document.querySelector('.gang-feature-info')
                ),
                from: distance(10),
                to: distance(-10)
            }
        ];

        document.querySelectorAll(
            '.gang-member img'
        ).forEach((image, index) => {

            const wrapper = wrapParallaxImage(image);

            if (!wrapper) return;

            gangLayers.push({
                element: wrapper,
                from: distance(index % 2 ? 16 : 12),
                to: distance(index % 2 ? -16 : -12)
            });

        });

        createParallaxTimeline(gang, gangLayers);

        const about = document.querySelector('.about-section');

        createParallaxTimeline(about, [
            {
                element: markParallaxLayer(
                    document.querySelector('.about-background')
                ),
                from: distance(16),
                to: distance(-16)
            },
            {
                element: markParallaxLayer(
                    document.querySelector('.about-content')
                ),
                from: distance(-14),
                to: distance(14)
            },
            {
                element: markParallaxLayer(
                    document.querySelector('.about-info')
                ),
                from: distance(10),
                to: distance(-10)
            }
        ]);

    }

    const desktopIntensity = lowPowerDevice ? 0.55 : 1;

    ScrollTrigger.matchMedia({

        '(min-width: 769px)': () => {
            setupParallax(desktopIntensity);
        },

        '(max-width: 768px)': () => {
            setupParallax(0.35);
        }

    });

}

initCinematicParallax();


/* =====================================
   CINEMATIC HORIZONTAL SECTIONS
===================================== */

function initCinematicHorizontalScroll() {

    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;

    if (
        !gsap ||
        !ScrollTrigger ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
        return;
    }

    function wrapParallaxImage(image) {

        if (!image) return null;

        if (
            image.parentElement?.classList.contains(
                'parallax-image-wrap'
            )
        ) {
            return image.parentElement;
        }

        const wrapper = document.createElement('div');
        wrapper.className = 'parallax-image-wrap';
        image.parentNode.insertBefore(wrapper, image);
        wrapper.appendChild(image);

        return wrapper;

    }

    function getHorizontalDistance(section, track) {

        const container = track.parentElement;
        const padding = container
            ? parseFloat(
                window.getComputedStyle(container).paddingLeft
            ) || 0
            : 0;

        return Math.max(
            0,
            track.scrollWidth -
            section.clientWidth +
            padding * 2
        );

    }

    function setupHorizontalSection(config) {

        const {
            section,
            track,
            panels,
            revealSelectors,
            progress
        } = config;

        if (!section || !track) return null;

        const wrappers = Array.from(
            track.querySelectorAll('img')
        ).map(wrapParallaxImage).filter(Boolean);

        const distance = () =>
            getHorizontalDistance(section, track);

        const timeline = gsap.timeline({
            scrollTrigger: {
                trigger: section,
                start: 'top top',
                end: () => `+=${distance()}`,
                pin: true,
                scrub: 1,
                invalidateOnRefresh: true,
                anticipatePin: 1,
                onUpdate: (self) => {

                    if (!progress) return;

                    progress.style.transform =
                        `scaleX(${self.progress})`;

                    progress.parentElement?.setAttribute(
                        'aria-valuenow',
                        String(Math.round(self.progress * 100))
                    );

                }
            }
        });

        timeline.to(track, {
            x: () => -distance(),
            duration: 1,
            ease: 'none'
        }, 0);

        wrappers.forEach((wrapper) => {

            timeline.fromTo(wrapper, {
                xPercent: -4
            }, {
                xPercent: 4,
                duration: 1,
                ease: 'none'
            }, 0);

        });

        panels.forEach((panel, index) => {

            const position =
                panels.length > 1
                    ? index / (panels.length - 1) * .9
                    : 0;

            timeline.fromTo(panel, {
                opacity: .72
            }, {
                opacity: 1,
                duration: .16,
                ease: 'power2.out'
            }, position);

            const revealElements = revealSelectors
                ? panel.querySelectorAll(revealSelectors)
                : [];

            if (revealElements.length) {

                timeline.fromTo(revealElements, {
                    opacity: 0,
                    y: 24
                }, {
                    opacity: 1,
                    y: 0,
                    duration: .12,
                    stagger: .025,
                    ease: 'power2.out'
                }, position);

            }

        });

        gsap.set(track, {
            willChange: 'transform'
        });

        wrappers.forEach((wrapper) => {
            gsap.set(wrapper, {
                willChange: 'transform'
            });
        });

        return () => {

            timeline.scrollTrigger?.kill();
            timeline.kill();

            gsap.set(track, {
                clearProps: 'transform,willChange'
            });

            wrappers.forEach((wrapper) => {
                gsap.set(wrapper, {
                    clearProps:
                        'transform,opacity,willChange'
                });
            });

        };

    }

    const configurations = [
        {
            section: document.querySelector('.characters-section'),
            track: document.querySelector('.characters-grid'),
            panels: Array.from(
                document.querySelectorAll('.character-card')
            ),
            revealSelectors: '.character-role, h3, p',
            progress: document.querySelector(
                '.cinematic-progress__bar'
            )
        },
        {
            section: document.querySelector('.world-section'),
            track: document.querySelector('.world-track'),
            panels: [
                document.querySelector('.world-featured'),
                ...document.querySelectorAll('.world-card')
            ],
            revealSelectors: '.location-region, h3, p'
        },
        {
            section: document.querySelector('.gallery-section'),
            track: document.querySelector('.gallery-grid'),
            panels: Array.from(
                document.querySelectorAll('.gallery-item')
            ),
            revealSelectors: '.gallery-overlay span, h3'
        }
    ];

    ScrollTrigger.matchMedia({

        '(min-width: 901px)': () => {

            const cleanups = configurations
                .map(setupHorizontalSection)
                .filter(Boolean);

            return () => {
                cleanups.forEach((cleanup) => cleanup());
            };

        }

    });

    let resizeFrame = null;

    window.addEventListener('resize', () => {

        if (resizeFrame !== null) return;

        resizeFrame = window.requestAnimationFrame(() => {
            resizeFrame = null;
            ScrollTrigger.refresh();
        });

    });

}

initCinematicHorizontalScroll();
