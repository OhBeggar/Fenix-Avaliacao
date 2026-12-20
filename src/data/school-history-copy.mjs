export const schoolHistory = {
  highlights: [
    { value: '2010', label: 'Primeiro registro da linha do tempo' },
    { value: '4 mostras', label: 'Edições próprias na linha do tempo' },
    { value: '1 mi+', label: 'Visualizações de Presepada' },
  ],
  intro: [
    'O Centro de Danças Fênix é uma escola dedicada ao ensino e à prática da dança de salão em Rio Branco, Acre. Sua trajetória reúne aprendizado, expressão artística, convivência e formação de dançarinos.',
    'Ao longo dos anos, a Fênix construiu uma presença na vida cultural acreana por meio de aulas, bailes, apresentações, festivais e mostras de dança.',
  ],
  trajectory: [
    'Registros de sua atuação artística incluem a participação da Cia. de Dança Fênix na programação do Festival de Dança do Aquiry, em 2010, e nas mostras promovidas pela Companhia Garatuja de Artes Cênicas, em 2015 e 2017.',
    'A escola também desenvolve suas próprias mostras, criando oportunidades para que alunos e professores compartilhem com o público o trabalho realizado dentro das salas de aula.',
  ],
  chapters: [
    {
      id: 'art',
      title: 'A arte que nos conecta',
      paragraphs: [
        'A dança de salão permite encontros, descobertas e diferentes formas de expressão. Por meio de ritmos brasileiros e internacionais, a Fênix proporciona experiências que aproximam pessoas e ampliam seus conhecimentos sobre música, movimento e cultura.',
      ],
    },
    {
      id: 'training',
      title: 'Formação e novas possibilidades',
      paragraphs: [
        'O programa de bolsistas integra a proposta de desenvolvimento da escola, oferecendo uma trajetória de aprendizado e evolução dentro da equipe.',
        'A formação envolve dedicação, prática, participação nas atividades da instituição e aperfeiçoamento técnico, respeitando as etapas e os critérios estabelecidos pela escola.',
        'Em 2018, o requerimento da Câmara registrava 29 bolsistas institucionais e 21 bolsistas de turma, além de 16 auxiliares.',
      ],
      link: { href: '#marco-camara-2018', label: 'Ver o registro de 2018' },
    },
    {
      id: 'video',
      title: 'Do Acre para o mundo',
      paragraphs: [
        'As apresentações da Fênix também ultrapassam os limites dos palcos presenciais. Seu acervo audiovisual compartilha coreografias com espectadores de diferentes lugares.',
        'A galeria reúne fotografias e vídeos de coreografias da III e da IV Mostra de Danças.',
      ],
      link: { href: '/galeria/', label: 'Explorar o acervo das mostras' },
      video: {
        title: 'Presepada',
        lead: 'Entre os destaques está a apresentação de forró',
        detail: ', que alcançou mais de um milhão de visualizações no canal da escola.',
        link: 'https://www.youtube.com/watch?v=gVQhPkqs39s',
        label: 'Assistir a Presepada no YouTube',
      },
    },
    {
      id: 'today',
      title: 'Uma história que continua',
      paragraphs: [
        'Cada turma, cada apresentação e cada pessoa que passa pela Fênix contribui para a construção de sua memória.',
        'Mais do que preservar o passado, queremos valorizar as experiências que nos trouxeram até aqui e abrir espaço para novas histórias.',
      ],
      signature: 'Centro de Danças Fênix — Rio Branco, Acre.',
      closing: 'A dança continua. E você pode fazer parte dessa história.',
    },
  ],
};
