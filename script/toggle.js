const stage = document.getElementById("scroll-stage");
const viewport = document.getElementById("scroll-viewport");
const track = document.getElementById("screen-track");
const screenCount = track.querySelectorAll(".screen").length;
const introScreen = track.querySelector(".lp-intro");
const lpSleeve = introScreen?.querySelector(".lp-sleeve");
const lpRecord = introScreen?.querySelector(".lp-record");
const INTRO_SCROLL_SCREENS = 4;
const PAGE_SCROLL_SCREENS = 1.6;
const COVER_REVEAL_END = 0.2;
const COVER_EXIT_END = 0.48;
const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
);
const dotCursor = document.getElementById("dot-cursor");
const canUseCustomCursor = window.matchMedia(
  "(hover: hover) and (pointer: fine)",
);

stage.style.setProperty("--screen-count", screenCount);
stage.style.setProperty("--intro-scroll-screens", INTRO_SCROLL_SCREENS);
stage.style.setProperty("--page-scroll-screens", PAGE_SCROLL_SCREENS);

let targetProgress = 0;
let currentProgress = 0;
let animationFrame = 0;
let lastAnimationTime = null;
let pageScrollInProgress = false;
let wheelGestureLocked = false;
let wheelIsIdle = true;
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

function updateIntroAnimation(progress) {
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
  const introProgress =
    introScrollDistance > 0 ? clamp01(scrollOffset / introScrollDistance) : 0;
  updateIntroAnimation(introProgress);

  targetProgress =
    viewport.offsetHeight > 0
      ? Math.min(
          screenCount - 1,
          Math.max(
            0,
            (scrollOffset - introScrollDistance) /
              (viewport.offsetHeight * PAGE_SCROLL_SCREENS),
          ),
        )
      : 0;

  if (prefersReducedMotion.matches) {
    currentProgress = targetProgress;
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
  window.clearTimeout(pageScrollEndTimer);
  if (wheelIsIdle) {
    wheelGestureLocked = false;
  }
}

function markWheelActivity() {
  wheelIsIdle = false;
  window.clearTimeout(wheelIdleTimer);
  wheelIdleTimer = window.setTimeout(() => {
    wheelIsIdle = true;
    if (!pageScrollInProgress) {
      wheelGestureLocked = false;
    }
  }, 350);
}

function handleWheel(event) {
  if (
    event.ctrlKey ||
    Math.abs(event.deltaY) <= Math.abs(event.deltaX)
  ) {
    return;
  }

  const stageRect = stage.getBoundingClientRect();
  const scrollOffset = -stageRect.top;
  const maxScrollOffset = stage.offsetHeight - viewport.offsetHeight;
  if (scrollOffset < -1 || scrollOffset > maxScrollOffset + 1) {
    return;
  }

  if (pageScrollInProgress || wheelGestureLocked) {
    event.preventDefault();
    markWheelActivity();
    return;
  }

  const introScrollDistance = viewport.offsetHeight * INTRO_SCROLL_SCREENS;
  const pageScrollDistance = viewport.offsetHeight * PAGE_SCROLL_SCREENS;
  const pageStops = [0];
  for (let page = 1; page < screenCount; page += 1) {
    pageStops.push(introScrollDistance + page * pageScrollDistance);
  }

  let nextStop;
  if (event.deltaY > 0) {
    nextStop = pageStops.find((stop) => stop > scrollOffset + 1);
  } else {
    for (let index = pageStops.length - 1; index >= 0; index -= 1) {
      if (pageStops[index] < scrollOffset - 1) {
        nextStop = pageStops[index];
        break;
      }
    }
  }
  if (nextStop === undefined) {
    return;
  }

  event.preventDefault();
  wheelGestureLocked = true;
  pageScrollInProgress = true;
  markWheelActivity();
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
