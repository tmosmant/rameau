import { lifeMap } from '../home.js';
import { gedcomTool, kinshipTable, kinshipTool, printTool, republicanTables, republicanTool } from './widgets.js';

const notice = '<p class="note">Las herramientas de este sitio están en español. Rameau, donde editas tu árbol, solo está en francés por ahora.</p>';

export default {
  home: {
    title: 'Rameau: árbol genealógico gratis en línea y lector GEDCOM',
    description: 'Crea tu árbol genealógico o abre un archivo GEDCOM en el navegador. Gratis, sin cuenta y con tus datos en tu dispositivo. En francés.',
    heading: 'Tu árbol genealógico, sencillo y gratis',
    lead: 'Añade a tus padres, abuelos y primos, con sus fotos y sus historias. Empieza ahora mismo, incluso sin cuenta.',
    tool: `<div class="actions"><a class="home-main" href="/?creer">Crear mi árbol</a><a class="home-second" href="/es/abrir-archivo-gedcom">Abrir un archivo GEDCOM</a><a class="home-second" href="/arbre/exemple">Ver un ejemplo</a></div>`,
    body: `${notice}
      ${lifeMap({ open: name => `Abrir la ficha de ${name}, en el árbol de ejemplo`, wedding: 'Boda', map: 'Tres generaciones del árbol de ejemplo, de 1928 a hoy' })}
      <h2>Qué puedes hacer</h2>
      <ul><li>Ver a todos tus antepasados de un vistazo, en árbol o en <a href="/arbre/exemple/ancetres/I8?forme=eventail">abanico</a>.</li>
        <li>Saber qué parentesco hay entre dos personas y el camino que las une.</li>
        <li>Leer una vida en orden, del nacimiento a la muerte, en una <a href="/arbre/exemple/personne/I1/frise">línea del tiempo</a>.</li>
        <li>Imprimir en A4 o A3, en una hoja o en varias para unir.</li></ul>
      <h2>Herramientas gratuitas, sin registro</h2>
      <ul><li><a href="/es/calcular-parentesco">Calculadora de parentesco</a>: ¿primo segundo o tío segundo?</li>
        <li><a href="/es/convertir-fecha-calendario-republicano">Conversor del calendario republicano francés</a>, para actas francesas de 1793 a 1805.</li>
        <li><a href="/es/arbol-genealogico-para-imprimir">Árbol genealógico en blanco para imprimir</a>, de 3 a 6 generaciones.</li></ul>
      <h2>Tus árboles son tuyos</h2>
      <p>Sin cuenta, todo se queda en tu navegador y no se envía nada. Con una cuenta, tus árboles te siguen en todos tus dispositivos y puedes compartirlos con tu familia. En ambos casos es gratis, y puedes exportar un archivo GEDCOM cuando quieras.</p>`,
  },
  gedcom: {
    title: 'Abrir un archivo GEDCOM (.ged) en línea, gratis',
    description: 'Abre un archivo GEDCOM en tu navegador y mira el árbol al instante. Gratis, sin cuenta, y el archivo se queda en tu dispositivo.',
    heading: 'Abrir un archivo GEDCOM en línea',
    lead: 'Elige tu archivo .ged y el árbol aparece enseguida. Sin cuenta, no se instala nada y el archivo no se envía a internet.',
    tool: gedcomTool('es'),
    body: `${notice}
      <p class="note">Si has iniciado sesión en Rameau, el árbol también se guarda en tu cuenta.</p>
      <h2>¿Qué es un archivo GEDCOM?</h2>
      <p>Es el formato de intercambio de la genealogía. Un archivo .ged contiene personas, fechas, lugares, vínculos familiares, notas y fuentes en forma de texto. Casi todos los programas y sitios de genealogía saben crearlo, así que puedes cambiar de herramienta sin volver a escribirlo todo.</p>
      <h2>Qué sabe leer Rameau</h2>
      <ul><li>Archivos <strong>.ged</strong> en GEDCOM 5.5.1 y 7, de hasta 32 MB.</li>
        <li>Archivos <strong>.gdz</strong> (GEDZIP) y <strong>.zip</strong> con sus fotos, de hasta 256 MB.</li>
        <li>Los acentos de los archivos antiguos de Windows. Solo falta la codificación ANSEL: en ese caso, vuelve a exportar en UTF-8.</li></ul>
      <p>Las líneas ilegibles y los vínculos que no llevan a ninguna parte se indican al abrir el archivo.</p>
      <h2>Preguntas frecuentes</h2>
      <h3>¿Puedo modificar el archivo?</h3>
      <p>Sí. Puedes corregir una ficha, añadir familiares, imprimir y exportar un archivo .ged actualizado. Tu archivo original no cambia nunca.</p>
      <h3>¿Por qué no se ven mis fotos?</h3>
      <p>Un archivo .ged solo contiene los nombres de las fotos. Ponlo en un .zip con las imágenes, o exporta un .gdz si tu programa lo permite.</p>`,
  },
  kinship: {
    title: 'Calcular el parentesco: primo segundo, tío abuelo…',
    description: 'Indica qué antepasado tenéis en común y mira vuestro parentesco: primo hermano, primo segundo, tío abuelo… Con tabla y grados.',
    heading: 'Calcular el parentesco',
    lead: 'Busca el antepasado más cercano que tenéis en común y di qué es para cada uno.',
    tool: kinshipTool('es'),
    body: `<h2>Tabla de parentesco</h2>
      <p>Cada casilla dice qué es la otra persona para ti. Los nombres están en masculino.</p>
      ${kinshipTable('es')}
      <h2>Primo hermano, primo segundo, primo tercero</h2>
      <ul><li><strong>Primos hermanos</strong>: tenéis los mismos abuelos.</li><li><strong>Primos segundos</strong>: tenéis los mismos bisabuelos. Vuestros padres son primos hermanos.</li><li><strong>Primos terceros</strong>: tenéis los mismos tatarabuelos.</li></ul>
      <h2>¿Y el hijo de mi primo?</h2>
      <p>El hijo de tu primo hermano es tu <strong>sobrino segundo</strong>, y tú eres su tío segundo. El primo hermano de tu padre o de tu madre es, por tanto, tu tío segundo. En algunos países se usan otros nombres.</p>
      <h2>Los grados de parentesco</h2>
      <p>En <strong>derecho civil</strong> se cuentan las generaciones desde ti hasta el antepasado común y luego hasta la otra persona: los primos hermanos están en 4.º grado. El <strong>derecho canónico</strong> antiguo solo contaba el lado más largo: los primos hermanos estaban en 2.º grado. Es la cuenta que aparece en las dispensas matrimoniales de los registros parroquiales.</p>
      <h2>En un árbol de verdad, es automático</h2>
      <p>Rameau encuentra el vínculo entre dos personas de tu árbol, por sangre o por matrimonio. <a href="/arbre/exemple/outils/parente?qui=I2&amp;pour=I8">Pruébalo con el árbol de ejemplo</a> (en francés).</p>`,
  },
  republican: {
    title: 'Conversor del calendario republicano francés',
    description: 'Convierte una fecha republicana francesa, como 12 de germinal del año VI, al calendario gregoriano y al revés. Con tablas de meses y años.',
    heading: 'Conversor del calendario republicano francés',
    lead: 'Elige la fecha que aparece en un acta francesa y mira cuál es en nuestro calendario, con el día de la semana. También funciona al revés.',
    tool: republicanTool('es'),
    body: `<h2>Tablas de equivalencias</h2>
      <p>El año empieza hacia el 22 de septiembre, pero no siempre el mismo día. Las fechas de los meses cambian uno o dos días de un año a otro.</p>
      ${republicanTables('es')}
      <h2>Por qué aparece en las actas francesas</h2>
      <p>La Convención adoptó este calendario en octubre de 1793 y contó el año I desde el 22 de septiembre de 1792, día de la proclamación de la República. El registro civil lo usó hasta el 10 de nivôse del año XIV, es decir, el 31 de diciembre de 1805. Al día siguiente, Francia volvió al calendario gregoriano.</p>
      <h2>Leer una fecha en un acta</h2>
      <ul><li>Cada mes tiene 30 días, en tres <em>décades</em> de diez días.</li>
        <li>El año termina con 5 días complementarios, o 6 en los años III, VII y XI (<em>jours complémentaires</em> o <em>sans-culottides</em>).</li>
        <li>El año suele estar escrito con letras: «l’an six de la République» es el año VI.</li></ul>
      <h2>¿Tienes antepasados franceses?</h2>
      <p>En Rameau puedes escribir «12 germinal an VI» tal como está en el acta, y la fecha se entiende. <a href="/es/">Descubre Rameau</a>.</p>`,
  },
  print: {
    title: 'Árbol genealógico en blanco para imprimir, gratis',
    description: 'Imprime un árbol genealógico en blanco, en abanico o en árbol, de 3 a 6 generaciones, en A4 o A3. Gratis y sin registro.',
    heading: 'Árbol genealógico en blanco para imprimir',
    lead: 'Elige la forma, el número de generaciones y el papel, e imprime. La ventana de impresión también permite guardarlo en PDF.',
    tool: printTool('es'),
    body: `<h2>¿Abanico o árbol?</h2>
      <p>El <strong>abanico</strong> reúne a mucha gente en una hoja y muestra de un vistazo las ramas vacías. El <strong>árbol</strong> deja más sitio para las fechas. Para 6 generaciones, usa papel A3.</p>
      <h2>¿Para qué sirven los números?</h2>
      <p>Son los números <strong>Sosa-Stradonitz</strong>, muy usados en genealogía. Tú eres el número 1. El padre de una persona tiene el doble de su número, y la madre, el doble más uno: tu padre es el 2, tu madre el 3 y tu abuelo materno el 6.</p>
      <table><thead><tr><th scope="col">Generación</th><th scope="col">Números</th><th scope="col">Personas</th></tr></thead><tbody>
        <tr><th scope="row">Padres</th><td>2 y 3</td><td>2</td></tr><tr><th scope="row">Abuelos</th><td>4 a 7</td><td>4</td></tr>
        <tr><th scope="row">Bisabuelos</th><td>8 a 15</td><td>8</td></tr><tr><th scope="row">Tatarabuelos</th><td>16 a 31</td><td>16</td></tr>
        <tr><th scope="row">6.ª generación</th><td>32 a 63</td><td>32</td></tr></tbody></table>
      <h2>Imprimir un árbol ya relleno</h2>
      <p>Introduce tu familia una vez en Rameau, o <a href="/es/abrir-archivo-gedcom">abre un archivo GEDCOM</a>, y el abanico se rellena solo, hasta 8 generaciones. <a href="/arbre/exemple/ancetres/I8?forme=eventail">Mira un ejemplo</a> (en francés).</p>`,
  },
};
