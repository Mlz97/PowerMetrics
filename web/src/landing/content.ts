// Todos los textos de la landing en ES/EN.
// Las cifras y nombres son datos de ejemplo hasta conectar la API real.

export const SQUAT_REPS = [0.62, 0.59, 0.56, 0.52, 0.47]; // m/s por rep (140 kg)
export const JUMPS = [38.4, 41.2, 40.1, 39.6, 37.9]; // cm por salto

export const BOARD = [
  { name: 'Lucía Martín', kg: 185, mv: 0.41, w: 1870, cm: 52.3, jw: 4420 },
  { name: 'Diego Romero', kg: 180, mv: 0.44, w: 1960, cm: 49.8, jw: 4310 },
  { name: 'Sara Gil', kg: 172.5, mv: 0.47, w: 1905, cm: 47.1, jw: 3980 },
  { name: 'Pablo Ortega', kg: 170, mv: 0.39, w: 1720, cm: 50.6, jw: 4510 },
  { name: 'Nerea Vidal', kg: 165, mv: 0.49, w: 1890, cm: 46.2, jw: 3870 },
];
export type Athlete = { kg: number; mv: number; w: number; cm: number; jw: number };
export type MetricId = keyof Athlete;
export type Lift = 'squat' | 'jump';
export type Lang = 'es' | 'en';
export type BoardMetric = {
  id: MetricId;
  es: string;
  en: string;
  main: (r: Athlete) => string;
  sub: (r: Athlete) => string;
};

export const ME: Athlete = { kg: 140, mv: 0.55, w: 1610, cm: 41.2, jw: 3640 };
export const MY_RANK: Record<MetricId, number> = { kg: 214, mv: 38, w: 121, cm: 96, jw: 133 };

export const METRICS: Record<Lift, BoardMetric[]> = {
  squat: [
    { id: 'kg', es: 'Carga', en: 'Load', main: (r) => `${r.kg} kg`, sub: (r) => `${r.mv.toFixed(2)} m/s · ${r.w} W` },
    { id: 'mv', es: 'Vel. media', en: 'Mean vel.', main: (r) => `${r.mv.toFixed(2)} m/s`, sub: (r) => `${r.kg} kg · ${r.w} W` },
    { id: 'w', es: 'Potencia', en: 'Power', main: (r) => `${r.w} W`, sub: (r) => `${r.kg} kg · ${r.mv.toFixed(2)} m/s` },
  ],
  jump: [
    { id: 'cm', es: 'Altura', en: 'Height', main: (r) => `${r.cm.toFixed(1)} cm`, sub: (r) => `${r.jw} W` },
    { id: 'jw', es: 'Potencia', en: 'Power', main: (r) => `${r.jw} W`, sub: (r) => `${r.cm.toFixed(1)} cm` },
  ],
};

export const CONTENT = {
  es: {
    meta: { navLabel: 'Principal', langLabel: 'Idioma', liftLabel: 'Ejercicio', metricLabel: 'Métrica' },
    lifts: { squat: 'Sentadilla', jump: 'Salto vertical' },
    nav: { how: 'Cómo funciona', metrics: 'Métricas', community: 'Comunidad', faq: 'FAQ', cta: 'Analizar ahora' },
    hero: {
      tag: 'VBT · ANÁLISIS POR VÍDEO',
      title: 'Cada rep,\nmedida.',
      body: 'Sube el vídeo de tu sentadilla o salto vertical y obtén velocidad, potencia y pérdida de velocidad en segundos. Sin encoders ni sensores: solo tu móvil.',
      cta: 'Analiza tu sentadilla',
      cta2: 'Ver métricas',
      note: 'SIN SENSORES · SOLO TU MÓVIL',
      mockChip: 'REP 1 · VEL. MEDIA',
      mockStatus: 'ANALIZADO',
      mockTitle: 'Sentadilla · 5 reps',
      stats: [
        { k: 'Vel. media', v: '0.55' },
        { k: 'Potencia', v: '1 610 W' },
        { k: 'Pérdida', v: '24%' },
      ],
    },
    strip: {
      label: 'Resumen',
      items: [
        { v: '< 30 s', k: 'Por vídeo analizado' },
        { v: '60 fps', k: 'Seguimiento fotograma a fotograma' },
        { v: '2', k: 'Ejercicios: sentadilla y salto' },
        { v: 'VBT', k: 'Entrenamiento basado en velocidad' },
      ],
    },
    how: {
      tag: 'CÓMO FUNCIONA',
      title: 'Del móvil al dato en tres pasos.',
      steps: [
        { n: '01', chip: 'GRABA', t: 'Graba tu serie de lado', b: 'Móvil a 2–3 m, con la barra o tu cuerpo entero en el plano. Una serie por vídeo.' },
        { n: '02', chip: 'SUBE', t: 'Súbelo desde la galería', b: 'Elige el ejercicio, indica la carga y sube el vídeo. Nosotros detectamos cada rep.' },
        { n: '03', chip: 'ENTRENA', t: 'Lee tus métricas', b: 'Velocidad, potencia y fatiga por rep. Guárdalo en tu histórico y compáralo con la comunidad.' },
      ],
      measure: {
        tag: 'CÓMO MEDIMOS',
        title: 'Tu altura convierte píxeles en metros.',
        body: 'Con la altura que indicas en tu perfil sabemos cuántos centímetros reales ocupa cada píxel del vídeo. Seguimos la barra o tu cuerpo fotograma a fotograma, medimos la distancia recorrida en píxeles, la pasamos a metros y la dividimos por el tiempo entre fotogramas: así salen la velocidad, el desplazamiento y la potencia de cada rep.',
      },
      vbt: {
        tag: 'POR QUÉ VBT',
        title: 'Entrenar por velocidad, no solo por kilos.',
        body: 'El VBT (Velocity Based Training) usa la velocidad de la barra para medir el esfuerzo real de cada serie. A una misma carga, si te mueves más lento estás más cerca del fallo.',
        points: [
          'Ajusta la carga al día: si la barra va lenta, bajas peso; si vuela, subes.',
          'Controla la fatiga: la pérdida de velocidad te dice cuándo cortar la serie.',
          'Estima tu 1RM sin ir al máximo, con tu perfil carga-velocidad.',
        ],
      },
    },
    metrics: {
      tag: 'MÉTRICAS',
      title: 'Lo que tu barra no te dice, tu vídeo sí.',
      squat: {
        chartTitle: 'Velocidad por rep',
        chartSub: 'm/s · 140 kg',
        note: 'La velocidad cayó un 24 %: buen punto para cortar la serie si entrenas fuerza.',
        stats: [
          { k: 'Velocidad media', v: '0.55 m/s', d: 'Media de las 5 reps' },
          { k: 'Pérdida de velocidad', v: '24%', d: 'De la rep 1 a la 5', accent: true },
          { k: 'Potencia pico', v: '1 610 W', d: '140 kg · rep 1' },
          { k: '1RM estimado', v: '168 kg', d: 'Perfil carga-velocidad' },
        ],
      },
      jump: {
        chartTitle: 'Altura por salto',
        chartSub: 'cm',
        note: 'Tu mejor salto cuenta para tu récord y para el ranking mensual.',
        stats: [
          { k: 'Mejor altura', v: '41.2 cm', d: 'Salto 2 de 5', accent: true },
          { k: 'Tiempo de vuelo', v: '580 ms', d: 'Detectado por fotograma' },
          { k: 'Potencia pico', v: '3 640 W', d: 'Fórmula de Sayers' },
          { k: 'Media', v: '39.4 cm', d: '5 saltos' },
        ],
      },
    },
    community: {
      tag: 'COMUNIDAD',
      title: 'Compite con PRs verificados por vídeo.',
      body: 'Rankings mensuales de sentadilla y salto vertical. Ordena por la métrica que quieras.',
      context: {
        squat: 'CATEGORÍA 83 KG · ESTE MES · VERIFICADO POR VÍDEO',
        jump: 'TODOS LOS PESOS · ESTE MES · VERIFICADO POR VÍDEO',
      },
      you: 'Tú',
    },
    faq: {
      title: 'Preguntas frecuentes',
      body: '¿Algo más? Escríbenos y te respondemos.',
      items: [
        { q: '¿Cuándo cuenta una sentadilla como válida?', a: 'Como en la normativa IPF: cuando la cadera rompe la paralela, es decir, cuando el pliegue de la cadera baja por debajo de la parte superior de la rodilla. Lo comprobamos con los puntos de cadera y rodilla que detecta el modelo en el vídeo; las reps que no llegan se cuentan, pero se marcan como no válidas.' },
        { q: '¿Qué necesito para empezar?', a: 'Solo un móvil que grabe a 30 fps o más (mejor 60 fps) y un navegador. No hace falta instalar nada ni comprar sensores.' },
        { q: '¿Cómo de precisas son las medidas?', a: 'Grabando de lado, con el móvil quieto y la barra o el cuerpo entero en plano, las medidas son consistentes de una sesión a otra, que es lo que importa para seguir tu progreso.' },
        { q: '¿Qué pasa con mis vídeos?', a: 'Tus vídeos solo se usan para calcular las métricas y se borran automáticamente a los 7 días. Lo único que conservamos son los números de cada serie, y solo apareces en el ranking si tú decides publicar tus resultados.' },
        { q: '¿Qué ejercicios analiza?', a: 'De momento sentadilla y salto vertical. Estamos trabajando en añadir más movimientos.' },
      ],
    },
    finalCta: {
      tag: 'EMPIEZA HOY',
      title: 'Tu próxima serie ya puede tener números.',
      body: 'Abre PowerMetrics en el navegador, sube un vídeo y mira tus reps.',
      button: 'Empezar ahora',
    },
    footer: { privacy: 'Privacidad', terms: 'Términos', contact: 'Contacto' },
    analyze: {
      back: 'Volver',
      tag: 'NUEVO ANÁLISIS',
      title: 'Analiza tu serie',
      body: 'Elige el ejercicio, indica tu altura y sube el vídeo. Te devolvemos el vídeo analizado y tus métricas rep a rep.',
      exercise: 'Ejercicio',
      load: 'Carga',
      loadHint: 'Opcional. Si la indicas, calculamos también la potencia.',
      loadPlaceholder: 'Sin carga',
      height: 'Tu altura',
      heightHint: 'La usamos para convertir los píxeles del vídeo en metros.',
      heightError: 'Introduce una altura entre 120 y 230 cm.',
      video: 'Vídeo',
      drop: 'Arrastra tu vídeo aquí',
      dropOr: 'o',
      choose: 'Elegir de la galería',
      dropHint: 'MP4 o MOV · máx. 200 MB y 60 s · grabado de lado',
      change: 'Cambiar vídeo',
      badType: 'Ese archivo no es un vídeo.',
      tooBig: 'El vídeo supera los 200 MB.',
      tooLong: 'El vídeo dura más de 60 s: recórtalo a una serie.',
      submit: 'Analizar vídeo',
      cancel: 'Cancelar',
      tipsTitle: 'Para un buen análisis',
      tips: {
        squat: ['La rep es válida si la cadera rompe la paralela: el pliegue de la cadera por debajo de la parte superior de la rodilla (normativa IPF).', 'Graba de lado, a 2–3 m de la barra.', 'Que el disco se vea entero en todas las reps.', 'Una serie por vídeo.'],
        jump: ['Graba de lado, con el cuerpo entero en el plano.', 'Móvil quieto, mejor en trípode o en un banco.', 'Graba a 60 fps o más.'],
      },
      resultTitle: 'Resultado',
      emptyTitle: 'Tu vídeo analizado aparecerá aquí',
      emptyBody: 'Sube un vídeo y pulsa «Analizar vídeo».',
      stages: { upload: 'Subiendo vídeo', queue: 'En cola', track: 'Siguiendo la barra', metrics: 'Calculando métricas' },
      stagesJump: { track: 'Siguiendo tu cuerpo' },
      errorTitle: 'No se pudo analizar el vídeo',
      errorBody: 'Comprueba la conexión y que el vídeo se vea bien, y vuelve a intentarlo.',
      retry: 'Reintentar',
      again: 'Analizar otro vídeo',
      privacy: 'El vídeo se borra automáticamente a los 7 días.',
      repsTitle: { squat: 'Velocidad por rep', jump: 'Altura por salto' },
      stats: {
        meanVelocity: 'Velocidad media',
        velocityLoss: 'Pérdida de velocidad',
        bestVelocity: 'Mejor rep',
        power: 'Potencia (mejor rep)',
        count: 'Reps',
        bestHeight: 'Mejor altura',
        flightTime: 'Tiempo de vuelo',
        meanHeight: 'Altura media',
        countJump: 'Saltos',
      },
      notes: {
        lossHigh: (n: number) => `La velocidad cayó un ${n} %: buen punto para cortar la serie.`,
        lossLow: (n: number) => `Solo un ${n} % de pérdida de velocidad: te queda margen para otra serie.`,
        jump: (n: number) => `Tu mejor salto fue el ${n}.º Cuenta para tu récord.`,
      },
    },
  },

  en: {
    meta: { navLabel: 'Main', langLabel: 'Language', liftLabel: 'Lift', metricLabel: 'Metric' },
    lifts: { squat: 'Squat', jump: 'Vertical jump' },
    nav: { how: 'How it works', metrics: 'Metrics', community: 'Community', faq: 'FAQ', cta: 'Analyze now' },
    hero: {
      tag: 'VBT · VIDEO ANALYSIS',
      title: 'Every rep,\nmeasured.',
      body: 'Upload a video of your squat or vertical jump and get velocity, power and velocity loss in seconds. No encoders, no sensors: just your phone.',
      cta: 'Analyze your squat',
      cta2: 'See the metrics',
      note: 'NO SENSORS · JUST YOUR PHONE',
      mockChip: 'REP 1 · MEAN VEL.',
      mockStatus: 'ANALYZED',
      mockTitle: 'Squat · 5 reps',
      stats: [
        { k: 'Mean vel.', v: '0.55' },
        { k: 'Peak power', v: '1 610 W' },
        { k: 'Vel. loss', v: '24%' },
      ],
    },
    strip: {
      label: 'Summary',
      items: [
        { v: '< 30 s', k: 'Per analyzed video' },
        { v: '60 fps', k: 'Frame-by-frame tracking' },
        { v: '2', k: 'Lifts: squat and jump' },
        { v: 'VBT', k: 'Velocity Based Training' },
      ],
    },
    how: {
      tag: 'HOW IT WORKS',
      title: 'From phone to data in three steps.',
      steps: [
        { n: '01', chip: 'RECORD', t: 'Film your set side-on', b: 'Phone 2–3 m away, with the bar or your whole body in frame. One set per video.' },
        { n: '02', chip: 'UPLOAD', t: 'Upload from your gallery', b: 'Pick the lift, enter the load and upload the video. We detect every rep.' },
        { n: '03', chip: 'TRAIN', t: 'Read your metrics', b: 'Velocity, power and fatigue per rep. Save it to your history and compare with the community.' },
      ],
      measure: {
        tag: 'HOW WE MEASURE',
        title: 'Your height turns pixels into metres.',
        body: 'Using the height in your profile, we work out how many real centimetres each pixel of the video covers. We track the bar or your body frame by frame, measure the distance travelled in pixels, convert it to metres and divide by the time between frames: that gives the velocity, displacement and power of every rep.',
      },
      vbt: {
        tag: 'WHY VBT',
        title: 'Train by speed, not just by kilos.',
        body: 'VBT (Velocity Based Training) uses bar speed to measure the real effort of each set. At the same load, moving slower means you are closer to failure.',
        points: [
          'Adjust load to the day: bar moving slow, drop weight; flying, add more.',
          'Manage fatigue: velocity loss tells you when to end the set.',
          'Estimate your 1RM without maxing out, from your load-velocity profile.',
        ],
      },
    },
    metrics: {
      tag: 'METRICS',
      title: 'What the bar won’t tell you, your video will.',
      squat: {
        chartTitle: 'Velocity per rep',
        chartSub: 'm/s · 140 kg',
        note: 'Velocity dropped 24%: a good point to end the set if you train for strength.',
        stats: [
          { k: 'Mean velocity', v: '0.55 m/s', d: 'Average across 5 reps' },
          { k: 'Velocity loss', v: '24%', d: 'From rep 1 to rep 5', accent: true },
          { k: 'Peak power', v: '1 610 W', d: '140 kg · rep 1' },
          { k: 'Estimated 1RM', v: '168 kg', d: 'Load-velocity profile' },
        ],
      },
      jump: {
        chartTitle: 'Height per jump',
        chartSub: 'cm',
        note: 'Your best jump counts towards your record and the monthly leaderboard.',
        stats: [
          { k: 'Best height', v: '41.2 cm', d: 'Jump 2 of 5', accent: true },
          { k: 'Flight time', v: '580 ms', d: 'Detected frame by frame' },
          { k: 'Peak power', v: '3 640 W', d: 'Sayers equation' },
          { k: 'Average', v: '39.4 cm', d: '5 jumps' },
        ],
      },
    },
    community: {
      tag: 'COMMUNITY',
      title: 'Compete with video-verified PRs.',
      body: 'Monthly squat and vertical jump leaderboards. Rank by whichever metric you like.',
      context: {
        squat: '83 KG CLASS · THIS MONTH · VIDEO-VERIFIED',
        jump: 'ALL BODYWEIGHTS · THIS MONTH · VIDEO-VERIFIED',
      },
      you: 'You',
    },
    faq: {
      title: 'Frequently asked',
      body: 'Anything else? Get in touch and we’ll answer.',
      items: [
        { q: 'When does a squat count as valid?', a: 'As in the IPF rules: when the hip breaks parallel, that is, when the hip crease goes below the top of the knee. We check it with the hip and knee points the model detects in the video; reps that fall short are counted but marked as not valid.' },
        { q: 'What do I need to get started?', a: 'Just a phone that records at 30 fps or more (60 fps is better) and a browser. Nothing to install, no sensors to buy.' },
        { q: 'How accurate are the numbers?', a: 'Filmed side-on, with the phone still and the bar or your whole body in frame, the numbers stay consistent session to session, which is what matters for tracking progress.' },
        { q: 'What happens to my videos?', a: 'Your videos are only used to calculate your metrics and are deleted automatically after 7 days. All we keep are the numbers from each set, and you only appear on a leaderboard if you choose to publish your results.' },
        { q: 'Which lifts does it analyze?', a: 'Squat and vertical jump for now. More movements are on the way.' },
      ],
    },
    finalCta: {
      tag: 'START TODAY',
      title: 'Your next set can come with numbers.',
      body: 'Open PowerMetrics in your browser, upload a video and see your reps.',
      button: 'Get started',
    },
    footer: { privacy: 'Privacy', terms: 'Terms', contact: 'Contact' },
    analyze: {
      back: 'Back',
      tag: 'NEW ANALYSIS',
      title: 'Analyze your set',
      body: 'Pick the lift, enter your height and upload the video. We send back the analyzed video and your rep-by-rep metrics.',
      exercise: 'Lift',
      load: 'Load',
      loadHint: 'Optional. If you add it, we also calculate power.',
      loadPlaceholder: 'No load',
      height: 'Your height',
      heightHint: 'We use it to turn video pixels into metres.',
      heightError: 'Enter a height between 120 and 230 cm.',
      video: 'Video',
      drop: 'Drag your video here',
      dropOr: 'or',
      choose: 'Choose from gallery',
      dropHint: 'MP4 or MOV · max 200 MB and 60 s · filmed side-on',
      change: 'Change video',
      badType: 'That file is not a video.',
      tooBig: 'The video is larger than 200 MB.',
      tooLong: 'The video is longer than 60 s: trim it to one set.',
      submit: 'Analyze video',
      cancel: 'Cancel',
      tipsTitle: 'For a good analysis',
      tips: {
        squat: ['A rep counts when the hip breaks parallel: the hip crease below the top of the knee (IPF rules).', 'Film side-on, 2–3 m from the bar.', 'Keep the whole plate in frame for every rep.', 'One set per video.'],
        jump: ['Film side-on with your whole body in frame.', 'Keep the phone still, ideally on a tripod or bench.', 'Record at 60 fps or more.'],
      },
      resultTitle: 'Result',
      emptyTitle: 'Your analyzed video will show up here',
      emptyBody: 'Upload a video and press “Analyze video”.',
      stages: { upload: 'Uploading video', queue: 'Queued', track: 'Tracking the bar', metrics: 'Calculating metrics' },
      stagesJump: { track: 'Tracking your body' },
      errorTitle: 'We couldn’t analyze the video',
      errorBody: 'Check your connection and that the video is clear, then try again.',
      retry: 'Try again',
      again: 'Analyze another video',
      privacy: 'Your video is deleted automatically after 7 days.',
      repsTitle: { squat: 'Velocity per rep', jump: 'Height per jump' },
      stats: {
        meanVelocity: 'Mean velocity',
        velocityLoss: 'Velocity loss',
        bestVelocity: 'Best rep',
        power: 'Power (best rep)',
        count: 'Reps',
        bestHeight: 'Best height',
        flightTime: 'Flight time',
        meanHeight: 'Average height',
        countJump: 'Jumps',
      },
      notes: {
        lossHigh: (n: number) => `Velocity dropped ${n}%: a good point to end the set.`,
        lossLow: (n: number) => `Only ${n}% velocity loss: you have room for another set.`,
        jump: (n: number) => `Your best jump was #${n}. It counts towards your record.`,
      },
    },
  },
};
