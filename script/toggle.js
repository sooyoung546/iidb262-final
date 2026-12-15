const stage = document.getElementById("scroll-stage");
const viewport = document.getElementById("scroll-viewport");
const track = document.getElementById("screen-track");
const screenCount = track.querySelectorAll(".screen").length;
const introScreen = document.querySelector(".lp-intro");
const lpSleeve = introScreen?.querySelector(".lp-sleeve");
const lpRecord = introScreen?.querySelector(".lp-record");
const INTRO_SCROLL_SCREENS = 4;
const INTRO_TRANSITION_SCREENS = 1;
const COVER_REVEAL_END = 0.2;
const COVER_EXIT_END = 0.48;
const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
);
const dotCursor = document.getElementById("dot-cursor");
const finalGraphic = document.getElementById("final-jungle-graphic");
const canUseCustomCursor = window.matchMedia(
  "(hover: hover) and (pointer: fine)",
);

stage.style.setProperty("--screen-count", screenCount);
stage.style.setProperty("--intro-scroll-screens", INTRO_SCROLL_SCREENS);
stage.style.setProperty("--intro-transition-screens", INTRO_TRANSITION_SCREENS);

let targetProgress = 0;
let currentProgress = 0;
let finalGraphicRevealProgress = 0;
let animationFrame = 0;
let lastAnimationTime = null;
let pageScrollInProgress = false;
let pageScrollTarget = null;
let wheelGestureLocked = false;
let wheelIdleTimer = 0;
let pageScrollEndTimer = 0;

function paintTrack(warp = 0, direction = 0) {
  const skew = -direction * warp * 3;
  const verticalScale = 1 - warp * 0.02;
  track.style.setProperty("--scroll-warp", warp.toFixed(3));
  track.style.transform = `translate3d(${-currentProgress * (100 / screenCount)}%, 0, 0) skewX(${skew}deg) scaleY(${verticalScale})`;
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function easeInOut(value) {
  return value * value * (3 - 2 * value);
}

function updateFinalGraphicReveal(progress) {
  finalGraphicRevealProgress = clamp01(progress - (screenCount - 2));
}

function updateIntroAnimation(progress, transitionProgress) {
  if (!introScreen || !lpSleeve || !lpRecord) {
    return;
  }

  const reveal = easeInOut(clamp01(progress / COVER_REVEAL_END));
  const coverExit = easeInOut(
    clamp01(
      (progress - COVER_REVEAL_END) / (COVER_EXIT_END - COVER_REVEAL_END),
    ),
  );
  const expansion = easeInOut(
    clamp01((progress - COVER_EXIT_END) / (1 - COVER_EXIT_END)),
  );
  const viewportWidth = viewport.clientWidth;
  const coverExitDistance = viewportWidth / 2 + lpSleeve.offsetWidth / 2 + 16;
  const coverNudge = viewportWidth * 0.1 * reveal;
  const recordSize = lpRecord.offsetWidth;
  const fullScreenScale =
    recordSize > 0
      ? Math.max(
          1,
          Math.hypot(viewportWidth, viewport.offsetHeight) / recordSize,
        )
      : 1;
  const reducedMotion = prefersReducedMotion.matches;

  introScreen.style.setProperty(
    "--cover-shift",
    `${-(coverNudge + (coverExitDistance - coverNudge) * coverExit)}px`,
  );
  introScreen.style.setProperty(
    "--record-shift",
    `${viewportWidth * 0.05 * reveal * (1 - coverExit)}px`,
  );
  introScreen.style.setProperty("--record-opacity", `${reveal}`);
  introScreen.style.setProperty(
    "--record-scale",
    `${1 + expansion * (fullScreenScale - 1) * (reducedMotion ? 0.15 : 1)}`,
  );
  introScreen.style.setProperty(
    "--record-rotation",
    `${expansion * (reducedMotion ? 0 : 360)}deg`,
  );
  introScreen.style.opacity = `${1 - transitionProgress}`;
}

function animateTrack(timestamp) {
  const elapsed =
    lastAnimationTime === null
      ? 16.67
      : Math.min(timestamp - lastAnimationTime, 100);
  lastAnimationTime = timestamp;
  const smoothing = 1 - Math.exp(-elapsed / 120);
  const previousProgress = currentProgress;
  currentProgress += (targetProgress - currentProgress) * smoothing;
  if (Math.abs(targetProgress - currentProgress) < 0.001) {
    currentProgress = targetProgress;
  }
  updateFinalGraphicReveal(currentProgress);
  const isSettled = currentProgress === targetProgress;
  const direction = Math.sign(targetProgress - previousProgress);
  const warp = isSettled
    ? 0
    : Math.min(
        1,
        Math.abs(targetProgress - currentProgress) * 3 +
          Math.abs(currentProgress - previousProgress) * 8,
      );
  paintTrack(warp, direction);

  if (currentProgress !== targetProgress) {
    animationFrame = window.requestAnimationFrame(animateTrack);
  } else {
    animationFrame = 0;
    lastAnimationTime = null;
  }
}

function updateScrollProgress() {
  const scrollOffset = Math.max(0, -stage.getBoundingClientRect().top);
  const introScrollDistance = viewport.offsetHeight * INTRO_SCROLL_SCREENS;
  const introTransitionDistance =
    viewport.offsetHeight * INTRO_TRANSITION_SCREENS;
  const introProgress =
    introScrollDistance > 0 ? clamp01(scrollOffset / introScrollDistance) : 0;
  const transitionProgress =
    introTransitionDistance > 0
      ? clamp01((scrollOffset - introScrollDistance) / introTransitionDistance)
      : 0;
  updateIntroAnimation(introProgress, transitionProgress);
  const pageScrollStart = introScrollDistance + introTransitionDistance;

  targetProgress =
    viewport.offsetHeight > 0
      ? Math.min(
          screenCount - 1,
          Math.max(0, (scrollOffset - pageScrollStart) / viewport.offsetHeight),
        )
      : 0;

  if (prefersReducedMotion.matches) {
    currentProgress = targetProgress;
    updateFinalGraphicReveal(currentProgress);
    paintTrack();
    lastAnimationTime = null;
    return;
  }

  if (!animationFrame) {
    animationFrame = window.requestAnimationFrame(animateTrack);
  }
}

function finishPageScroll() {
  pageScrollInProgress = false;
  pageScrollTarget = null;
  window.clearTimeout(pageScrollEndTimer);
}

function markWheelActivity() {
  wheelGestureLocked = true;
  window.clearTimeout(wheelIdleTimer);
  wheelIdleTimer = window.setTimeout(() => {
    wheelGestureLocked = false;
  }, 120);
}

function handleWheel(event) {
  if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
    return;
  }

  const stageRect = stage.getBoundingClientRect();
  const scrollOffset = -stageRect.top;
  const introScrollDistance = viewport.offsetHeight * INTRO_SCROLL_SCREENS;
  const pageScrollStart =
    introScrollDistance + viewport.offsetHeight * INTRO_TRANSITION_SCREENS;
  const maxScrollOffset = stage.offsetHeight - viewport.offsetHeight;
  if (
    scrollOffset < introScrollDistance - 1 ||
    scrollOffset > maxScrollOffset + 1
  ) {
    return;
  }

  if (wheelGestureLocked) {
    event.preventDefault();
    markWheelActivity();
    return;
  }

  const pageStops = [];
  for (let page = 0; page < screenCount; page += 1) {
    pageStops.push(pageScrollStart + page * viewport.offsetHeight);
  }

  const currentStop =
    pageScrollInProgress && pageScrollTarget !== null
      ? pageScrollTarget
      : scrollOffset;
  let nextStop;
  if (event.deltaY > 0) {
    nextStop = pageStops.find((stop) => stop > currentStop + 1);
  } else {
    for (let index = pageStops.length - 1; index >= 0; index -= 1) {
      if (pageStops[index] < currentStop - 1) {
        nextStop = pageStops[index];
        break;
      }
    }
  }
  if (nextStop === undefined) {
    finishPageScroll();
    return;
  }

  event.preventDefault();
  markWheelActivity();
  pageScrollInProgress = true;
  pageScrollTarget = nextStop;
  window.clearTimeout(pageScrollEndTimer);
  const stageStart = window.scrollY + stageRect.top;
  window.scrollTo({
    top: stageStart + nextStop,
    behavior: prefersReducedMotion.matches ? "auto" : "smooth",
  });
  pageScrollEndTimer = window.setTimeout(finishPageScroll, 2000);
}

function handleWindowScroll() {
  updateScrollProgress();
  if (pageScrollInProgress) {
    window.clearTimeout(pageScrollEndTimer);
    pageScrollEndTimer = window.setTimeout(finishPageScroll, 180);
  }
}

window.addEventListener("scroll", handleWindowScroll, { passive: true });
window.addEventListener("resize", updateScrollProgress, { passive: true });
window.addEventListener("wheel", handleWheel, { passive: false });
prefersReducedMotion.addEventListener("change", updateScrollProgress);
updateScrollProgress();

function initializeJungleParticles(graphic) {
  if (!graphic?.naturalWidth || prefersReducedMotion.matches) {
    return;
  }

  const graphicWrap = graphic.closest(".jungle-particle-wrap");
  if (!graphicWrap || graphicWrap.querySelector(".jungle-particle-canvas")) {
    return;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "jungle-particle-canvas";
  canvas.setAttribute("aria-hidden", "true");
  graphicWrap.append(canvas);

  const context = canvas.getContext("2d");
  if (!context) {
    canvas.remove();
    return;
  }

  const sampleCanvas = document.createElement("canvas");
  const sampleWidth = Math.min(560, graphic.naturalWidth);
  const sampleHeight = Math.round(
    sampleWidth * (graphic.naturalHeight / graphic.naturalWidth),
  );
  sampleCanvas.width = sampleWidth;
  sampleCanvas.height = sampleHeight;
  const sampleContext = sampleCanvas.getContext("2d", {
    willReadFrequently: true,
  });
  if (!sampleContext) {
    canvas.remove();
    return;
  }

  sampleContext.drawImage(graphic, 0, 0, sampleWidth, sampleHeight);
  const pixels = sampleContext.getImageData(
    0,
    0,
    sampleWidth,
    sampleHeight,
  ).data;
  const groups = new Map();
  const sampleSpacing = 4;

  for (let y = 0; y < sampleHeight; y += sampleSpacing) {
    for (let x = 0; x < sampleWidth; x += sampleSpacing) {
      const pixelIndex = (y * sampleWidth + x) * 4;
      const alpha = Math.round((pixels[pixelIndex + 3] / 255) * 4) / 4;
      if (alpha < 0.25) {
        continue;
      }

      const red = Math.min(255, Math.round(pixels[pixelIndex] / 32) * 32);
      const green = Math.min(255, Math.round(pixels[pixelIndex + 1] / 32) * 32);
      const blue = Math.min(255, Math.round(pixels[pixelIndex + 2] / 32) * 32);
      const color = `rgba(${red}, ${green}, ${blue}, ${alpha})`;
      let particles = groups.get(color);
      if (!particles) {
        particles = [];
        groups.set(color, particles);
      }
      particles.push({
        u: Math.min(1, (x + Math.random() * sampleSpacing) / sampleWidth),
        v: Math.min(1, (y + Math.random() * sampleSpacing) / sampleHeight),
        x: 0,
        y: 0,
        scatterX: 0,
        scatterY: 0,
        revealDelay: Math.random() * 0.4,
        originOffsetX: (Math.random() - 0.5) * 12,
        originOffsetY: (Math.random() - 0.5) * 12,
        phase: Math.random() * Math.PI * 2,
        drift: 0.35 + Math.random() * 0.65,
        radius: 0.8 + Math.random() * 0.9,
      });
    }
  }

  let width = 0;
  let height = 0;
  let particleFrame = 0;
  let lastFrameTime = null;
  let isVisible = false;
  let lastPointerX = null;
  let lastPointerY = null;

  function drawParticles(timestamp) {
    particleFrame = 0;
    if (!width || !height) {
      return;
    }

    const elapsed =
      lastFrameTime === null
        ? 0
        : Math.min((timestamp - lastFrameTime) / 1000, 0.05);
    lastFrameTime = timestamp;
    const time = timestamp / 1000;
    const driftDistance = Math.min(width, height) * 0.008;
    const scatterDecay = Math.exp(-elapsed / 1.4);
    context.clearRect(0, 0, width, height);

    for (const [color, particles] of groups) {
      context.beginPath();
      for (const particle of particles) {
        const reveal = clamp01(
          (finalGraphicRevealProgress - particle.revealDelay) /
            (1 - particle.revealDelay),
        );
        const easedReveal = reveal * (2 - reveal);
        const originX = width / 2 + particle.originOffsetX;
        const originY = height / 2 + particle.originOffsetY;
        const homeX = originX + (particle.u * width - originX) * easedReveal;
        const homeY = originY + (particle.v * height - originY) * easedReveal;
        particle.scatterX *= scatterDecay;
        particle.scatterY *= scatterDecay;
        const drift = driftDistance * particle.drift;
        particle.x =
          homeX +
          Math.sin(time * 0.72 + particle.phase) * drift +
          particle.scatterX;
        particle.y =
          homeY +
          Math.cos(time * 0.58 + particle.phase * 1.31) * drift +
          particle.scatterY;

        context.moveTo(particle.x + particle.radius, particle.y);
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      }
      context.fillStyle = color;
      context.fill();
    }

    if (isVisible) {
      particleFrame = window.requestAnimationFrame(drawParticles);
    }
  }

  function resizeCanvas() {
    const bounds = graphicWrap.getBoundingClientRect();
    if (!bounds.width || !bounds.height) {
      return;
    }

    if (particleFrame) {
      window.cancelAnimationFrame(particleFrame);
      particleFrame = 0;
    }

    width = bounds.width;
    height = bounds.height;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    lastFrameTime = null;

    for (const particles of groups.values()) {
      for (const particle of particles) {
        particle.x = particle.u * width;
        particle.y = particle.v * height;
        particle.scatterX = 0;
        particle.scatterY = 0;
      }
    }
    graphicWrap.classList.add("has-particles");
    drawParticles(performance.now());
  }

  graphicWrap.addEventListener("pointermove", (event) => {
    const bounds = canvas.getBoundingClientRect();
    const pointerX = event.clientX - bounds.left;
    const pointerY = event.clientY - bounds.top;
    const movementX = lastPointerX === null ? 0 : pointerX - lastPointerX;
    const movementY = lastPointerY === null ? 0 : pointerY - lastPointerY;
    lastPointerX = pointerX;
    lastPointerY = pointerY;
    const speed = Math.min(Math.hypot(movementX, movementY), 32);
    const radius = Math.max(70, Math.min(140, width * 0.18));

    for (const particles of groups.values()) {
      for (const particle of particles) {
        const dx = particle.x - pointerX;
        const dy = particle.y - pointerY;
        const distance = Math.hypot(dx, dy);
        if (distance === 0 || distance >= radius) {
          continue;
        }

        const influence = 1 - distance / radius;
        const impulse = influence * (8 + speed * 0.65);
        const swirl = influence * speed * 0.08;
        particle.scatterX +=
          (dx / distance) * impulse -
          (dy / distance) * swirl +
          movementX * 0.08 * influence;
        particle.scatterY +=
          (dy / distance) * impulse +
          (dx / distance) * swirl +
          movementY * 0.08 * influence;
      }
    }
  });
  graphicWrap.addEventListener("pointerleave", () => {
    lastPointerX = null;
    lastPointerY = null;
  });

  new ResizeObserver(resizeCanvas).observe(graphicWrap);
  new IntersectionObserver(([entry]) => {
    isVisible = entry.isIntersecting;
    if (isVisible && !particleFrame) {
      lastFrameTime = null;
      particleFrame = window.requestAnimationFrame(drawParticles);
    } else if (!isVisible && particleFrame) {
      window.cancelAnimationFrame(particleFrame);
      particleFrame = 0;
      lastFrameTime = null;
    }
  }).observe(graphicWrap);
}

if (finalGraphic && !prefersReducedMotion.matches) {
  const startParticles = () => initializeJungleParticles(finalGraphic);
  if (finalGraphic.complete) {
    startParticles();
  } else {
    finalGraphic.addEventListener("load", startParticles, { once: true });
  }
}

if (dotCursor && canUseCustomCursor.matches) {
  const wobbleSelector = [
    ".tour-item",
    ".title-sunshine",
    ".title-worldtour",
    ".main-graphic-wrap",
    ".screen-nav span",
    ".media-placeholder",
    ".media-caption",
    ".poster-footer img",
  ].join(", ");
  let lastWobbleTarget = null;

  window.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType === "touch") {
        return;
      }

      dotCursor.style.transform = `translate3d(${event.clientX - 4}px, ${event.clientY - 4}px, 0)`;
      dotCursor.classList.add("is-visible");

      const target =
        event.target instanceof Element
          ? event.target.closest(wobbleSelector)
          : null;
      if (target !== lastWobbleTarget) {
        lastWobbleTarget = target;
        if (
          target &&
          !prefersReducedMotion.matches &&
          !target.classList.contains("cursor-wobble")
        ) {
          target.classList.add("cursor-wobble");
          const clearWobble = (animationEvent) => {
            if (
              animationEvent.target === target &&
              animationEvent.animationName === "cursor-pass-wobble"
            ) {
              target.classList.remove("cursor-wobble");
              target.removeEventListener("animationend", clearWobble);
              target.removeEventListener("animationcancel", clearWobble);
            }
          };
          target.addEventListener("animationend", clearWobble);
          target.addEventListener("animationcancel", clearWobble);
        }
      }
    },
    { passive: true },
  );
  window.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget) {
      dotCursor.classList.remove("is-visible");
    }
  });
  window.addEventListener("blur", () => {
    dotCursor.classList.remove("is-visible");
  });
}

track.addEventListener("click", (event) => {
  const playButton = event.target.closest(".media-placeholder");
  if (!playButton || !track.contains(playButton)) {
    return;
  }

  const videoId = playButton.dataset.videoId;
  if (!videoId) {
    throw new Error("YouTube play button is missing its video ID.");
  }

  if (window.location.protocol === "file:") {
    window.open(
      `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&autoplay=1`,
      "_blank",
      "noopener,noreferrer",
    );
    return;
  }

  const videoTitle = playButton
    .closest(".media-group")
    .querySelector(".media-caption").textContent;
  const player = document.createElement("iframe");
  player.className = "media-placeholder youtube-player";
  player.title = `Play ${videoTitle}`;
  player.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0&playsinline=1`;
  player.allow =
    "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
  player.allowFullscreen = true;
  player.referrerPolicy = "strict-origin-when-cross-origin";

  playButton.replaceWith(player);
});
