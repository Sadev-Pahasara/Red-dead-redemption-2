
(() => {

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

        lenis.on('scroll', ScrollTrigger.update);

        gsap.ticker.add((time) => {
            lenis.raf(time * 1000);
        });

        gsap.ticker.lagSmoothing(0);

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

    const images = [];
    const frameBatchSize = 12;
    let loadedCount = 0;
    let failedFrames = [];

    const state = {
        frame: 0
    };

    let animationTimeline = null;

    let animationReady = false;

    let renderPending = false;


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

        const width = window.innerWidth;
        const height = window.innerHeight;

        canvas.width = Math.round(width * pixelRatio);
        canvas.height = Math.round(height * pixelRatio);

        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;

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

        const image = images[frameIndex];

        if (
            !image ||
            !image.complete ||
            !image.naturalWidth
        ) {
            return;
        }

        const canvasWidth = window.innerWidth;
        const canvasHeight = window.innerHeight;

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
       PRELOAD ALL FRAMES
    ======================================== */

    function loadFrame(index) {

        return new Promise((resolve) => {

            const image = new Image();

            images[index] = image;

            image.onload = () => {

                loadedCount++;

                updateLoading(
                    loadedCount,
                    CONFIG.frameCount
                );

                if (
                    animationReady &&
                    Math.round(state.frame) === index
                ) {
                    requestRender();
                }

                resolve(true);

            };

            image.onerror = () => {

                loadedCount++;
                failedFrames.push(getFramePath(index + 1));

                updateLoading(
                    loadedCount,
                    CONFIG.frameCount
                );

                resolve(false);

            };

            image.src = getFramePath(index + 1);

        });

    }


    async function preloadRemainingFrames() {

        for (
            let firstIndex = 1;
            firstIndex < CONFIG.frameCount;
            firstIndex += frameBatchSize
        ) {

            const batch = [];
            const batchEnd = Math.min(
                firstIndex + frameBatchSize,
                CONFIG.frameCount
            );

            for (let index = firstIndex; index < batchEnd; index++) {
                batch.push(loadFrame(index));
            }

            await Promise.all(batch);

        }

        if (failedFrames.length) {
            console.warn(
                `Could not load ${failedFrames.length} cinematic frame(s):`,
                failedFrames
            );
        } else {
            console.log(
                `Successfully loaded ${CONFIG.frameCount} frames.`
            );
        }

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
        resizeCanvas
    );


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

        });

    });

})();
