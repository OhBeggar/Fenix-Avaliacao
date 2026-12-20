<script module>
  const paths = {
    home: 'M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z',
    audition: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2 2m8.8 8.8 2 2m0-12.8-2 2m-8.8 8.8-2 2',
    bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9m-8 12a2 2 0 0 0 4 0',
    users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-17a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm13 17v-2a4 4 0 0 0-3-3.9M16 4.2a3 3 0 0 1 0 5.6',
    teacher: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a4 4 0 0 1 4-4h6m5 0v6m-3-3h6',
    rooms: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm-2 6h18M9 4v16',
    file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Zm0 0v5h5M9 13h6m-6 4h4',
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM16 16l4 4',
    menu: 'M4 6h16M4 12h16M4 18h16',
    mail: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm-1 2 9 6 9-6',
    more: 'M12 5h.01M12 12h.01M12 19h.01',
    close: 'm6 6 12 12M18 6 6 18',
    arrowLeft: 'm10 5-7 7 7 7m-7-7h18',
    arrowRight: 'm14 5 7 7-7 7m7-7H3',
    arrowDown: 'm5 14 7 7 7-7m-7 7V3',
    external: 'M7 17 17 7M7 7h10v10',
    chevronLeft: 'm15 5-7 7 7 7',
    chevronRight: 'm9 5 7 7-7 7',
    help: 'M9 8a3 3 0 1 1 4.5 2.6c-1.1.7-1.5 1.4-1.5 2.9m0 4h.01',
    eye: 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Zm10-2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
    eyeOff: 'm3 3 18 18M10 6.2c.6-.1 1.3-.2 2-.2 6.4 0 10 6 10 6a16 16 0 0 1-2.8 3.1m-3 2.1a11 11 0 0 1-4.2.8c-6.4 0-10-6-10-6a16 16 0 0 1 4-4.1',
    add: 'M12 5v14M5 12h14',
    key: 'M8 3a5 5 0 1 0 3.1 8.9L16 17h3v3h3v-5l-9.1-9.1A5 5 0 0 0 8 3Zm0 5h.01',
    copy: 'M9 7h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM17 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h2',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
    logout: 'M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m5-14 6 6-6 6m6-6H8',
    save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2ZM7 21v-8h10v8M7 3v5h8',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6',
    edit: 'm14 6 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z',
    fingerprint: 'M3 11a9 9 0 0 1 18 0m-15 3v-3a6 6 0 0 1 12 0v3a13 13 0 0 1-2 7m-7-1c.8-1.6 1-3.4 1-5v-4a2 2 0 0 1 4 0v4c0 2.2-.3 4.5-1.2 6.5M5 18c.5-.8.8-1.8.8-2.7',
    check: 'm5 12 4 4L19 6',
    loader: 'M12 3a9 9 0 0 1 9 9',
    play: 'm8 5 12 7-12 7Z',
    pause: 'M9 5v14m6-14v14',
    camera: 'M4 7h4l2-3h4l2 3h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm8 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    calendar: 'M6 3v4m12-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
    timetable: 'M6 3v4m12-4v3M3 10h9m-2 11H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3m-4 1a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 2v3l2 1',
    graduation: 'm2 9 10-5 10 5-10 5-10-5Zm4 2v5c3 3 9 3 12 0v-5m4-2v7',
  };
</script>

<script>
  import './interface.css';

  let { name, size = 18 } = $props();
</script>

<svg class="ui-icon" class:ui-spinner={name === 'loader'} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
  <path d={paths[name]} />
</svg>

<style>
  .ui-icon { display: inline-block; flex: none; vertical-align: middle; }
</style>
