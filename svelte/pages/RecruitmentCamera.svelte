<script>
  import { onMount } from 'svelte';
  let { onscan, onclose } = $props();
  let video = $state();
  let status = $state('Solicitando acesso à câmera…');

  onMount(() => {
    let stopped = false;
    let stream;
    let timer;
    const stop = () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        status = 'A câmera não está disponível neste endereço. Use a busca para encontrar a inscrição.';
        return;
      }
      try {
        const { default: decode } = await import('jsqr');
        if (stopped) return;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped) {
          stop();
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (stopped) return;
        status = 'Enquadre o QR Code do comprovante.';
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new Error();
        timer = setInterval(() => {
          if (!video.videoWidth) return;
          const size = Math.min(video.videoWidth, video.videoHeight);
          canvas.width = canvas.height = Math.min(size, 480);
          context.drawImage(video, (video.videoWidth - size) / 2, (video.videoHeight - size) / 2, size, size, 0, 0, canvas.width, canvas.height);
          const frame = context.getImageData(0, 0, canvas.width, canvas.height);
          const result = decode(frame.data, frame.width, frame.height, { inversionAttempts: 'dontInvert' });
          if (!result) return;
          if (!/^FENIX-[\w-]{24}$/.test(result.data)) {
            status = 'Use o QR Code do comprovante de inscrição.';
            return;
          }
          stop();
          onscan(result.data);
        }, 180);
      } catch {
        if (!stopped) status = 'A câmera está indisponível. Busque pelo número da inscrição ou pelo nome.';
        stop();
      }
    }

    void start();
    return stop;
  });
</script>

<div class="camera">
  <div class="viewfinder">
    <video bind:this={video} playsinline muted aria-label="Imagem da câmera para escanear QR Code"></video>
    <div class="guide" aria-hidden="true"></div>
  </div>
  <p role="status">{status}</p>
  <button type="button" class="btn-light" onclick={onclose}>Fechar câmera</button>
</div>

<style>
  .camera { display: grid; gap: .65rem; justify-items: start; margin-top: .8rem; }
  .viewfinder { width: min(100%, 24rem); position: relative; margin-inline: auto; }
  .guide { position: absolute; inset: 18%; border: 2px solid #fff; border-radius: 1rem; box-shadow: 0 0 0 2px #22161b; pointer-events: none; }
  video { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; background: #211719; border-radius: .55rem; }
  p { margin: 0; }
</style>
