(() => {

    const preloader = document.querySelector('#preloader');
    const content = document.querySelector('.preloader__frame');
    const progressBar = document.querySelector('.preloader__bar');
    const progressTrack = document.querySelector('.preloader__track');
    const percentageLabel = document.querySelector('.preloader__percent');
    const statusLabel = document.querySelector('.preloader__status');

    if (!preloader || !content || !progressBar || !percentageLabel) {
        return;
    }

    const reducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
    ).matches;
    const gsapAvailable = window.gsap &&
        typeof window.gsap.timeline === 'function';
    const progressState = { value: 0 };

    let introComplete = false;
    let assetsReady = false;
    let finished = false;
    let timeoutId;

    function renderProgress(value) {

        const percentage = Math.round(value);

        progressBar.style.transform = `scaleX(${percentage / 100})`;
        percentageLabel.textContent = `${percentage}%`;
        progressTrack?.setAttribute('aria-valuenow', String(percentage));

    }


    function updateProgress(loaded, total) {

        if (!Number.isFinite(loaded) || !Number.isFinite(total) || total < 1) {
            return;
        }

        const target = Math.max(0, Math.min(100, (loaded / total) * 100));

        if (gsapAvailable && !reducedMotion) {
            window.gsap.to(progressState, {
                value: target,
                duration: 0.45,
                ease: 'power1.out',
                onUpdate: () => renderProgress(progressState.value)
            });
        } else {
            progressState.value = target;
            renderProgress(target);
        }

    }


    function completePreloader() {

        if (finished) return;

        finished = true;
        preloader.remove();
        document.documentElement.classList.remove('preloader-active');

        if (window.AOS) {
            window.AOS.init({
                duration: 1000,
                easing: 'ease-out-cubic',
                once: true,
                offset: 100,
                delay: 0,
                disable: reducedMotion
            });
            window.AOS.refreshHard();
        } else {
            console.error('AOS could not be loaded. Scroll reveals are unavailable.');
        }

        window.dispatchEvent(new Event('rdr2:preloader-complete'));

    }


    function finishWhenReady() {

        if (!introComplete || !assetsReady || finished) return;

        window.clearTimeout(timeoutId);

        if (gsapAvailable && !reducedMotion) {
            window.gsap.timeline({
                onComplete: completePreloader
            })
                .to(content, {
                    autoAlpha: 0,
                    y: -10,
                    duration: 0.3,
                    ease: 'power2.in'
                })
                .to(preloader, {
                    autoAlpha: 0,
                    duration: 0.75,
                    ease: 'power2.inOut'
                }, '-=0.08');
        } else {
            preloader.style.opacity = '0';
            preloader.style.visibility = 'hidden';
            completePreloader();
        }

    }


    window.addEventListener(
        'rdr2:essential-assets-ready',
        (event) => {
            const { loaded, total, failed } = event.detail || {};

            updateProgress(loaded, total);

            if (failed && statusLabel) {
                statusLabel.textContent = 'CONTINUING WITHOUT THE OPENING FRAME';
            }

            assetsReady = true;
            finishWhenReady();
        },
        { once: true }
    );

    timeoutId = window.setTimeout(() => {
        if (finished || assetsReady) return;

        console.error(
            'Essential asset loading did not finish in time. Continuing without it.'
        );

        if (statusLabel) {
            statusLabel.textContent = 'ASSET CHECK TIMED OUT';
        }

        assetsReady = true;
        finishWhenReady();
    }, 15000);

    if (gsapAvailable && !reducedMotion) {
        window.gsap.fromTo(
            content,
            { autoAlpha: 0, y: 14 },
            {
                autoAlpha: 1,
                y: 0,
                duration: 0.85,
                ease: 'power2.out',
                onComplete: () => {
                    introComplete = true;
                    finishWhenReady();
                }
            }
        );
    } else {
        introComplete = true;
    }

    finishWhenReady();

})();
