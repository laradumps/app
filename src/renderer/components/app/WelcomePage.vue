<script setup>
import AmbientBackdrop from '@/components/app/AmbientBackdrop.vue';
import WelcomeHero from '@/components/app/WelcomeHero.vue';
</script>

<template>
    <div class="relative isolate flex h-full w-full flex-col items-center justify-center overflow-hidden">
        <div id="output"></div>
        <AmbientBackdrop />
        <WelcomeHero />
    </div>
</template>
