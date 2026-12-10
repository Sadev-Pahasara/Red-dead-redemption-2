(() => {
    const tracker = document.querySelector('#journey-tracker');
    const rail = tracker?.querySelector('.journey-tracker__rail');
    const horse = tracker?.querySelector('.journey-tracker__horse');
    const horseMotion = horse?.querySelector('.journey-tracker__horse-motion');
    const progressLine = tracker?.querySelector('.journey-tracker__progress-line');
    const milestones = tracker
        ? Array.from(tracker.querySelectorAll('.journey-tracker__milestone'))
        : [];

    if (
        !tracker ||
        !rail ||
        !horse ||
        !horseMotion ||
        !progressLine ||
        !milestones.length
    ) {
        return;
    }

    const sectionIds = [
        'home',
        'watch-scene',
        'story',
        'characters',
        'world',
        'gang',
        'gallery',
        'about'
    ];

    const sections = sectionIds
        .map((id) => document.getElementById(id))
        .filter(Boolean);

    if (sections.length !== sectionIds.length) {
        console.error('The journey tracker could not find every section.');
        return;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    let currentX = 0;
    let lenis = window.rdr2Lenis || null;
    let trackerScrollTrigger = null;
    let resizeFrame = null;
    let trackerInitialized = false;
    let milestoneRatios = [];
    const journeyState = {
        progress: 0
    };

    if (!gsap || !ScrollTrigger) {
        console.error('GSAP ScrollTrigger is required by the journey tracker.');
        return;
    }

    const moveJourney = gsap?.quickTo
        ? gsap.quickTo(journeyState, 'progress', {
            duration: reducedMotion ? 0.01 : 0.08,
            ease: 'power1.out',
            onUpdate: () => {
                const railWidth = rail.getBoundingClientRect().width;
                const coordinate = railWidth * journeyState.progress;

                updateMilestones(journeyState.progress);
                horseMotion.style.transform =
                    `translate3d(${coordinate}px, 0, 0)`;
                progressLine.style.transform =
                    `scaleX(${journeyState.progress})`;
            }
        })
        : null;

    function getSectionMetrics() {
        const scrollTop = window.scrollY || document.documentElement.scrollTop;

        return sections.map((section) => {
            const rect = section.getBoundingClientRect();

            return {
                top: rect.top + scrollTop,
                height: rect.height
            };
        });
    }

    function getMilestoneRatios() {
        const railRect = rail.getBoundingClientRect();
        const railWidth = railRect.width;

        if (!railWidth) return milestones.map(() => 0);

        return milestones.map((milestone) => {
            const milestoneRect = milestone.getBoundingClientRect();
            const milestoneCenter =
                milestoneRect.left - railRect.left +
                milestoneRect.width / 2;

            return Math.min(1, Math.max(0, milestoneCenter / railWidth));
        });
    }

    function updateMilestonePositions() {
        const metrics = getSectionMetrics();
        const journeyEnd = metrics[metrics.length - 1]?.top || 0;

        if (!journeyEnd) {
            milestoneRatios = milestones.map(() => 0);
            return;
        }

        metrics.forEach((metric, index) => {
            const ratio = Math.min(1, Math.max(0, metric.top / journeyEnd));

            milestones[index].style.setProperty(
                '--position',
                `${ratio * 100}%`
            );
        });

        milestoneRatios = getMilestoneRatios();
    }

    function updateMilestones(progress) {
        let index = 0;

        milestoneRatios.forEach((threshold, milestoneIndex) => {
            if (progress + 5e-5 >= threshold) {
                index = milestoneIndex;
            }
        });

        milestones.forEach((milestone, milestoneIndex) => {
            const isActive = milestoneIndex === index;
            const isCompleted = milestoneIndex < index;

            milestone.classList.toggle('is-active', isActive);
            milestone.classList.toggle('is-selected', isActive);
            milestone.classList.toggle('is-completed', isCompleted);
            milestone.classList.toggle('is-upcoming', !isActive && !isCompleted);

            if (isActive) {
                milestone.setAttribute('aria-current', 'step');
            } else {
                milestone.removeAttribute('aria-current');
            }
        });
    }

    function setVisualPosition(progress) {
        updateMilestones(progress);

        const railWidth = rail.getBoundingClientRect().width;
        const targetX = railWidth * progress;

        if (moveJourney) {
            moveJourney(progress);
            return;
        }

        const previousX = currentX;

        if (reducedMotion) {
            currentX = targetX;
            horseMotion.style.transform = `translate3d(${currentX}px, 0, 0)`;
            progressLine.style.transform = `scaleX(${progress})`;
            return;
        }

        const animate = () => {
            currentX += (targetX - currentX) * 0.16;
            horseMotion.style.transform = `translate3d(${currentX}px, 0, 0)`;
            progressLine.style.transform = `scaleX(${progress})`;

            if (Math.abs(targetX - currentX) > 0.25) {
                requestAnimationFrame(animate);
            } else {
                currentX = targetX;
                horseMotion.style.transform = `translate3d(${currentX}px, 0, 0)`;
            }
        };

        if (Math.abs(previousX - targetX) > 0.25) {
            requestAnimationFrame(animate);
        }
    }

    function calculateJourneyProgress(scrollProgress) {
        const metrics = getSectionMetrics();
        const scrollRange = trackerScrollTrigger
            ? trackerScrollTrigger.end - trackerScrollTrigger.start
            : 0;
        const scrollTop = trackerScrollTrigger
            ? trackerScrollTrigger.start + scrollRange * scrollProgress
            : 0;
        let sectionIndex = metrics.length - 1;

        for (let i = 0; i < metrics.length - 1; i += 1) {
            if (scrollTop < metrics[i + 1].top) {
                sectionIndex = i;
                break;
            }
        }

        if (sectionIndex === metrics.length - 1) {
            return {
                progress: 1,
                sectionIndex
            };
        }

        const section = metrics[sectionIndex];
        const nextSection = metrics[sectionIndex + 1];
        const sectionDistance = Math.max(1, nextSection.top - section.top);
        const sectionProgress = Math.min(
            1,
            Math.max(0, (scrollTop - section.top) / sectionDistance)
        );
        const journeyStart = milestoneRatios[sectionIndex];
        const journeyEnd = milestoneRatios[sectionIndex + 1];

        return {
            progress: journeyStart +
                (journeyEnd - journeyStart) * sectionProgress,
            sectionIndex
        };
    }

    function updateTracker(scrollProgress) {
        const journey = calculateJourneyProgress(scrollProgress);

        setVisualPosition(journey.progress);
    }

    function resetInitialPosition() {
        if (window.location.hash) {
            const sectionId = decodeURIComponent(
                window.location.hash.slice(1)
            );
            const section = document.getElementById(sectionId);

            if (section) {
                if (lenis) {
                    lenis.scrollTo(section, {
                        duration: 0,
                        immediate: true
                    });
                } else {
                    section.scrollIntoView({
                        behavior: 'auto',
                        block: 'start'
                    });
                }
            }

            return;
        }

        window.scrollTo(0, 0);

        if (lenis) {
            lenis.scrollTo(0, {
                duration: 0,
                immediate: true
            });
        }
    }

    function syncInitialTrackerPosition() {
        resetInitialPosition();
        ScrollTrigger.refresh();

        const progress = window.location.hash
            ? trackerScrollTrigger.progress
            : 0;

        updateTracker(progress);
    }

    function initializeTracker() {
        if (trackerInitialized) return;

        trackerInitialized = true;
        resetInitialPosition();
        updateMilestonePositions();

        trackerScrollTrigger = ScrollTrigger.create({
            trigger: document.documentElement,
            start: 'top top',
            end: 'bottom bottom',
            invalidateOnRefresh: true,
            onUpdate: (self) => updateTracker(self.progress)
        });

        syncInitialTrackerPosition();
    }

    function scrollToSection(sectionId) {
        const section = document.getElementById(sectionId);

        if (!section) return;

        if (lenis) {
            lenis.scrollTo(section, {
                duration: reducedMotion ? 0.01 : 1.2,
                easing: (t) => 1 - Math.pow(1 - t, 3)
            });
        } else {
            section.scrollIntoView({
                behavior: reducedMotion ? 'auto' : 'smooth',
                block: 'start'
            });
        }
    }

    milestones.forEach((milestone) => {
        milestone.addEventListener('click', () => {
            const target = milestone.dataset.target;

            milestones.forEach((item) => item.classList.remove('is-selected'));
            scrollToSection(target);
        });
    });

    window.addEventListener('rdr2:lenis-ready', () => {
        lenis = window.rdr2Lenis || lenis;

        if (trackerInitialized) {
            syncInitialTrackerPosition();
        }
    });

    if (window.rdr2Lenis) {
        lenis = window.rdr2Lenis;
    }

    function handleResize() {
        if (resizeFrame !== null) return;

        resizeFrame = requestAnimationFrame(() => {
            resizeFrame = null;
            ScrollTrigger.refresh();

            if (trackerScrollTrigger) {
                updateMilestonePositions();
                updateTracker(trackerScrollTrigger.progress);
            }
        });
    }

    window.addEventListener('resize', handleResize, { passive: true });

    if (typeof window.ResizeObserver === 'function') {
        const railObserver = new window.ResizeObserver(handleResize);
        railObserver.observe(rail);
    }

    const fontsReady = document.fonts?.ready || Promise.resolve();
    const loadReady = document.readyState === 'complete'
        ? Promise.resolve()
        : new Promise((resolve) => {
            window.addEventListener('load', resolve, { once: true });
        });

    Promise.all([loadReady, fontsReady]).then(() => {
        requestAnimationFrame(() => {
            initializeTracker();

            requestAnimationFrame(() => {
                syncInitialTrackerPosition();
            });
        });
    });

    window.addEventListener('pageshow', (event) => {
        if (event.persisted || !trackerInitialized) return;

        requestAnimationFrame(() => {
            syncInitialTrackerPosition();
        });
    }, { once: true });
})();
