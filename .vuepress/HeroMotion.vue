<template>
  <canvas ref="canvas" class="hero-motion" aria-hidden="true" />
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';

const props = defineProps<{ src: string }>();
const canvas = ref<HTMLCanvasElement | null>(null);
let dispose: (() => void) | undefined;

// Coordinates in the source illustration. Only the loose hair and ribbon tails move.
const regions = [
  { x: 993, y: 145, width: 126, height: 188, tipShift: 6, axis: 'hair' },
  { x: 1445, y: 308, width: 171, height: 128, tipShift: 13, axis: 'ribbon' },
];
const flecks = [
  { x: 0.12, y: 0.79, size: 2.4, span: 124, seconds: 14, phase: 0.58 },
  { x: 0.34, y: 0.88, size: 2, span: 136, seconds: 16, phase: 0.24 },
  { x: 0.49, y: 0.62, size: 1.7, span: 123, seconds: 16, phase: 0.66 },
  { x: 0.53, y: 0.71, size: 2.1, span: 136, seconds: 17, phase: 0.76 },
  { x: 0.62, y: 0.92, size: 3.1, span: 142, seconds: 15, phase: 0.45 },
  { x: 0.77, y: 0.80, size: 2.1, span: 126, seconds: 16, phase: 0.32 },
  { x: 0.86, y: 0.66, size: 2.6, span: 119, seconds: 14, phase: 0.63 },
  { x: 0.92, y: 0.88, size: 1.8, span: 104, seconds: 15, phase: 0.32 },
];

onMounted(() => {
  const layer = canvas.value!;
  const context = layer.getContext('2d');
  if (!context) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const image = new Image();
  const patches = regions.map((region) => {
    const patch = document.createElement('canvas');
    patch.width = region.width;
    patch.height = region.height;
    const mask = document.createElement('canvas');
    mask.width = region.width;
    mask.height = region.height;
    const maskContext = mask.getContext('2d')!;
    maskContext.scale(region.width / 2, region.height / 2);
    const fade = maskContext.createRadialGradient(1, 1, 0.2, 1, 1, 1);
    fade.addColorStop(0, '#000');
    fade.addColorStop(1, '#0000');
    maskContext.fillStyle = fade;
    maskContext.fillRect(0, 0, 2, 2);
    return { region, patch, mask, paint: patch.getContext('2d')! };
  });
  let width = 0;
  let height = 0;
  let density = 1;
  let scale = 1;
  let left = 0;
  let top = 0;
  let frame = 0;
  let elapsed = 0;
  let lastPaint = 0;
  let inView = false;

  function resize() {
    ({ clientWidth: width, clientHeight: height } = layer);
    density = Math.min(devicePixelRatio || 1, 2);
    layer.width = Math.round(width * density);
    layer.height = Math.round(height * density);
    if (!image.naturalWidth) return;
    const style = getComputedStyle(layer);
    scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    left = (width - image.naturalWidth * scale) * parseFloat(style.getPropertyValue('--hero-image-x')) / 100;
    top = (height - image.naturalHeight * scale) * parseFloat(style.getPropertyValue('--hero-image-y')) / 100;
  }

  function paintFrame(now: number) {
    frame = requestAnimationFrame(paintFrame);
    if (!width || !height || now - lastPaint < 30) return;
    elapsed += lastPaint ? Math.min(now - lastPaint, 60) / 1000 : 0;
    lastPaint = now;
    context!.setTransform(density, 0, 0, density, 0, 0);
    context!.clearRect(0, 0, width, height);

    if (image.naturalWidth) {
      for (const { region, patch, mask, paint } of patches) {
        const { x, y, width: w, height: h, tipShift, axis } = region;
        const ribbon = axis === 'ribbon';
        const delay = ribbon ? 0.65 : 0;
        const breeze = Math.sin((elapsed - delay) * 0.92) * 0.72 + Math.sin(elapsed * 0.37) * 0.28;
        const shear = breeze * tipShift / (ribbon ? w : h);
        const margin = 16;
        paint.setTransform(1, 0, 0, 1, 0, 0);
        paint.clearRect(0, 0, w, h);
        paint.save();
        // Keep the edge nearest the root in place and bend toward the free end.
        paint.transform(1, ribbon ? shear : 0, ribbon ? 0 : shear, 1, 0, 0);
        paint.drawImage(image, x - margin, y - margin, w + margin * 2, h + margin * 2,
          -margin, -margin, w + margin * 2, h + margin * 2);
        paint.restore();
        paint.save();
        paint.globalCompositeOperation = 'destination-in';
        paint.drawImage(mask, 0, 0);
        paint.restore();
        context!.drawImage(patch, left + x * scale, top + y * scale, w * scale, h * scale);
      }
    }

    context!.fillStyle = '#ffedc4';
    for (const fleck of flecks) {
      const phase = (elapsed / fleck.seconds + fleck.phase) % 1;
      const travel = (phase - 0.5) * Math.min(fleck.span, width * 0.22);
      const x = width * fleck.x + travel;
      const y = height * fleck.y - travel * 0.18 + Math.sin(elapsed * 0.65 + fleck.phase * 5) * 2.2;
      context!.globalAlpha = Math.sin(phase * Math.PI) ** 2 * 0.88;
      context!.beginPath();
      context!.ellipse(x, y, fleck.size, fleck.size * 0.68, -0.18, 0, 2 * Math.PI);
      context!.fill();
    }
    context!.globalAlpha = 1;
  }

  function updateMotion() {
    if (inView && !reduced.matches) {
      if (!frame) frame = requestAnimationFrame(paintFrame);
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
      lastPaint = 0;
      context!.clearRect(0, 0, width, height);
    }
  }

  const sizeObserver = new ResizeObserver(resize);
  const viewObserver = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    updateMotion();
  });
  sizeObserver.observe(layer);
  viewObserver.observe(layer);
  reduced.addEventListener('change', updateMotion);
  image.onload = resize;
  image.src = props.src;
  resize();
  dispose = () => {
    cancelAnimationFrame(frame);
    image.onload = null;
    sizeObserver.disconnect();
    viewObserver.disconnect();
    reduced.removeEventListener('change', updateMotion);
  };
});
onUnmounted(() => dispose?.());
</script>

<style scoped>
.hero-motion {
  position: absolute;
  inset: 0;
  z-index: -2;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .hero-motion { visibility: hidden; }
}
</style>
