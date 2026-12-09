<template>
    <div
        aria-hidden="true"
        class="welcome-drift pointer-events-none absolute -inset-[30%] -z-10 text-base-content"
    ></div>
    <div
        aria-hidden="true"
        class="welcome-grid pointer-events-none absolute inset-0 -z-10 text-base-content"
    ></div>
</template>

<style scoped>
.welcome-grid {
    background-image: radial-gradient(currentColor 1px, transparent 1px);
    background-size: 22px 22px;
    opacity: 0.07;
    mask-image: radial-gradient(ellipse 55% 50% at 50% 45%, black, transparent);
}
.welcome-drift {
    background:
        radial-gradient(40% 40% at 30% 40%, rgb(253 190 22 / 0.04), transparent 70%),
        radial-gradient(35% 35% at 72% 62%, color-mix(in oklab, currentColor 4%, transparent), transparent 70%);
    animation: welcome-drift 28s ease-in-out infinite alternate;
    will-change: transform;
}
@keyframes welcome-drift {
    to {
        transform: translate3d(6%, 4%, 0);
    }
}
:global(html[data-inactive]) .welcome-drift {
    animation-play-state: paused;
}
@media (prefers-reduced-motion: reduce) {
    .welcome-drift {
        animation: none;
    }
}
@media (forced-colors: active) {
    .welcome-drift,
    .welcome-grid {
        display: none;
    }
}
</style>
