'use strict';
const paths = {
 home:'M3 10 12 3l9 7v9q0 2-2 2h-5v-7h-4v7H5q-2 0-2-2Z',
 plan:'M5 5H19Q21 5 21 7V19Q21 21 19 21H5Q3 21 3 19V7Q3 5 5 5ZM8 3V7M16 3V7M3 10H21M8 15l2 2 5-4',
 wrong:'M6 3h13v18H6q-3 0-3-3V6q0-3 3-3ZM3 18q0-2 3-2h13M9 7l5 5m0-5-5 5',
 shelf:'M3 4h4v16H3zM10 4v16M14 5l4-1 4 15-4 1z',
 ai:'M10 4C11 11 12 12 19 13C12 14 11 15 10 22C9 15 8 14 1 13C8 12 9 11 10 4ZM19 2V8M16 5H22',
 gear:'M10 2h4l.6 2.4 2.2 1.3 2.5-.6 2 3.5-1.8 1.9v3l1.8 1.9-2 3.5-2.5-.6-2.2 1.3L14 22h-4l-.6-2.4-2.2-1.3-2.5.6-2-3.5 1.8-1.9v-3L2.7 8.6l2-3.5 2.5.6 2.2-1.3ZM15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0Z',
 upload:'M12 15V3M7 8l5-5 5 5M3 14v5q0 2 2 2h14q2 0 2-2v-5',
 paste:'M9 5H6Q4 5 4 7V20Q4 22 6 22H18Q20 22 20 20V7Q20 5 18 5H15M9 3h6v4H9zM8.5 12h7M8.5 16h5',
 plus:'M12 4v16M4 12h16',close:'M5 5l14 14M5 19 19 5',down:'M6 9l6 6 6-6',
 right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',arrow:'M4 12h16M14 6l6 6-6 6',
 grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
 list:'M3 6h1M8 6h13M3 12h1M8 12h13M3 18h1M8 18h13',
 date:'M5 5H19Q21 5 21 7V19Q21 21 19 21H5Q3 21 3 19V7Q3 5 5 5ZM8 3V7M16 3V7M3 10H21',
 file:'M6 2h8l5 5v15H5V2ZM14 2v6h5M9 12h6M9 16h4',
 folder:'M3 5h7l2 2h9v13H3ZM3 10h18',
 layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 flash:'M7 5H19Q21 5 21 7V18Q21 20 19 20H7Q5 20 5 18V7Q5 5 7 5ZM2 16V4Q2 2 4 2H16M14 9l-4 4h5l-3 4',
 edit:'M14 5l5 5M4 20l5-1L21 7l-5-5L4 14Z',
 check:'M4 12l5 5L20 6',circle:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
 book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14',
 target:'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12l6-6M17 7V4l4-2v4z',
 download:'M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5',
 trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7M14 10v7',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
 chart:'M4 20V12M12 20V4M20 20V8',
 flip:'M3 11a9 9 0 0 1 16-5l2 3M21 4v5h-5M21 13a9 9 0 0 1-16 5l-2-3M3 20v-5h5',
 more:'M5 12h.1M12 12h.1M19 12h.1',
 sort:'M6 4v16m-3-3 3 3 3-3M11 5h10M11 10h7M11 15h4',
 send:'M22 2 2 10l8 4 4 8 8-20ZM10 14 22 2',
 flag:'M5 22V4Q8 2 13 4T21 4V15Q17 17 13 15T5 15'
};
function ico(name,size=19){
 return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name==='more'?3.4:1.85}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]||''}"/></svg>`
}

Object.assign(paths,{
 shipwreck:'M12 3v18M12 21L4 9m8 12 8-12M6 13h12M8 17q4 2 8 0M3 21h18',
 island:'M3 18q8-10 18 0H3ZM12 14q3-6-1-10M5 7q2-4 6-3-5 2-4 6M11 4q6-4 9 2-6-2-7 1M3 21h18',
 compass:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM16.5 7.5l-3 6-6 3 3-6Z',
 waves:'M2 7q2 2 5 0t5 0 5 0 5 0M2 12q2 2 5 0t5 0 5 0 5 0M2 17q2 2 5 0t5 0 5 0 5 0',
 moon:'M20.5 14.2A9 9 0 0 1 9.8 3.5a9 9 0 1 0 10.7 10.7Z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19',
 menu:'M3 6h18M3 12h18M3 18h18',
 share:'M5 13v7h14v-7M12 16V3m-5 5 5-5 5 5',
 link:'M9.5 14.5l5-5M10 6l2-2a5.6 5.6 0 0 1 8 8l-2 2M14 18l-2 2a5.6 5.6 0 0 1-8-8l2-2',
  quote:'M8 7H5v5h3q0 3-2 5M16 7h-3v5h3q0 3-2 5',
  up:'M6 15l6-6 6 6',
  flask:'M9 3h6M10 3v6.2L5.2 18a2 2 0 0 0 1.8 3h10a2 2 0 0 0 1.8-3L14 9.2V3M8.8 15h6.4',
});
