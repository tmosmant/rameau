import { lifeMap } from '../home.js';
import { gedcomTool, kinshipTable, kinshipTool, printTool, republicanTables, republicanTool } from './widgets.js';

const notice = '<p class="note">The tools on this site are in English. Rameau itself, where you edit your tree, is only in French for now.</p>';

export default {
  home: {
    title: 'Rameau: free online family tree maker and GEDCOM viewer',
    description: 'Build your family tree or open a GEDCOM file in your browser. Free, no account needed, and your data stays on your device. App in French.',
    heading: 'Your family tree, simple and free',
    lead: 'Add your parents, grandparents and cousins, with their photos and stories. Start right away, even without an account.',
    tool: `<div class="actions"><a class="home-main" href="/?creer">Start my tree</a><a class="home-second" href="/en/open-gedcom-file">Open a GEDCOM file</a><a class="home-second" href="/arbre/exemple">See an example</a></div>`,
    body: `${notice}
      ${lifeMap({ open: name => `Open the profile of ${name}, in the example tree`, wedding: 'Wedding', map: 'Three generations of the example tree, from 1928 to today' })}
      <h2>What you can do with it</h2>
      <ul><li>See all your ancestors at once, as a tree or as a <a href="/arbre/exemple/ancetres/I8?forme=eventail">fan chart</a>.</li>
        <li>Find how two people are related, and the path between them.</li>
        <li>Read a life in order, from birth to death, as a <a href="/arbre/exemple/personne/I1/frise">timeline</a>.</li>
        <li>Print on A4 or A3, on one sheet or on several to put together.</li></ul>
      <h2>Free tools, no sign-up</h2>
      <ul><li><a href="/en/cousin-calculator">Cousin calculator</a>: second cousin, or first cousin once removed?</li>
        <li><a href="/en/french-republican-calendar-converter">French Republican calendar converter</a>, for French records from 1793 to 1805.</li>
        <li><a href="/en/printable-family-tree">Printable blank family tree</a>, from 3 to 6 generations.</li></ul>
      <h2>Your trees belong to you</h2>
      <p>Without an account, everything stays in your browser and nothing is sent. With an account, your trees follow you on all your devices and you can share them with relatives. Either way it is free, and you can export a GEDCOM file at any time.</p>`,
  },
  gedcom: {
    title: 'Open a GEDCOM file online: free .ged viewer',
    description: 'Open a GEDCOM (.ged) file in your browser and see the family tree at once. Free, no account, and the file stays on your device.',
    heading: 'Open a GEDCOM file online',
    lead: 'Choose your .ged file and the tree appears. Without an account, there is nothing to install and the file is not uploaded.',
    tool: gedcomTool('en'),
    body: `${notice}
      <p class="note">If you are signed in to Rameau, the tree is also saved to your account.</p>
      <h2>What is a GEDCOM file?</h2>
      <p>It is the exchange format of genealogy. A .ged file holds people, dates, places, family links, notes and sources as plain text. Nearly every genealogy program and website can write one, so you can change tools without typing everything again.</p>
      <h2>What Rameau can read</h2>
      <ul><li><strong>.ged</strong> files in GEDCOM 5.5.1 and 7, up to 32 MB.</li>
        <li><strong>.gdz</strong> (GEDZIP) and <strong>.zip</strong> archives with their photos, up to 256 MB.</li>
        <li>Accents from old Windows files. Only the ANSEL encoding is not supported: export again as UTF-8.</li></ul>
      <p>Lines that cannot be read and links that lead nowhere are reported when the file opens.</p>
      <h2>Common questions</h2>
      <h3>Can I edit the file?</h3>
      <p>Yes. You can correct a person, add relatives, print, then export an updated .ged file. Your original file is never changed.</p>
      <h3>Why are my photos missing?</h3>
      <p>A .ged file only holds the names of the photos. Put it in a .zip with the images, or export a .gdz file if your program offers it.</p>`,
  },
  kinship: {
    title: 'Cousin calculator: second cousin or once removed?',
    description: 'Say which ancestor you share and see how you are related: first cousin, second cousin, once removed, great-aunt… With a cousin chart.',
    heading: 'Cousin calculator',
    lead: 'Find the closest ancestor you have in common, then say what that person is to each of you.',
    tool: kinshipTool('en'),
    body: `<h2>Cousin chart</h2>
      <p>Each cell says what the other person is to you. Terms are given for a man.</p>
      ${kinshipTable('en')}
      <h2>First, second, third cousins</h2>
      <ul><li><strong>First cousins</strong> share grandparents.</li><li><strong>Second cousins</strong> share great-grandparents.</li><li><strong>Third cousins</strong> share great-great-grandparents.</li></ul>
      <h2>What does “once removed” mean?</h2>
      <p>It means the two of you are not in the same generation. Your first cousin’s child is your first cousin once removed, and so is your parent’s first cousin. Two generations apart is “twice removed”.</p>
      <h2>Degrees of kinship</h2>
      <p>In <strong>civil law</strong>, count the generations up from you to the common ancestor, then down to the other person: first cousins are in the 4th degree. Traditional <strong>canon law</strong> only counted the longer side: first cousins were in the 2nd degree. That is the count used for marriage dispensations in old Catholic registers.</p>
      <h2>In a real tree, it is automatic</h2>
      <p>Rameau finds the link between any two people in your tree, by blood or by marriage. <a href="/arbre/exemple/outils/parente?qui=I2&amp;pour=I8">Try it on the example tree</a> (in French).</p>`,
  },
  republican: {
    title: 'French Republican calendar converter (1792–1805)',
    description: 'Convert a French Republican date, such as 12 Germinal Year VI, to the Gregorian calendar and back. With tables of months and years I to XIV.',
    heading: 'French Republican calendar converter',
    lead: 'Pick a date found in a French record to see it in our calendar, with the day of the week. It works the other way round too.',
    tool: republicanTool('en'),
    body: `<h2>Conversion tables</h2>
      <p>The year starts around 22 September, but not always on the same day. The dates of the months shift by a day or two from one year to the next.</p>
      ${republicanTables('en')}
      <h2>Why French records use it</h2>
      <p>The Convention adopted this calendar in October 1793 and counted Year I from 22 September 1792, the day the Republic was proclaimed. Civil records used it until 10 Nivôse Year XIV, or 31 December 1805. France went back to the Gregorian calendar the next day.</p>
      <h2>Reading a date in a record</h2>
      <ul><li>Every month has 30 days, in three <em>décades</em> of ten days.</li>
        <li>The year ends with 5 complementary days, or 6 in Years III, VII and XI (<em>jours complémentaires</em> or <em>sans-culottides</em>).</li>
        <li>The year is often spelled out: “l’an six de la République” is Year VI.</li></ul>
      <h2>Building a tree with French ancestors?</h2>
      <p>In Rameau you can type “12 germinal an VI” as the record has it, and the date is understood. <a href="/en/">See what Rameau does</a>.</p>`,
  },
  print: {
    title: 'Printable blank family tree: fan chart or pedigree',
    description: 'Print a blank family tree as a fan chart or a pedigree chart, from 3 to 6 generations, on A4 or A3. Free, no sign-up.',
    heading: 'Printable blank family tree',
    lead: 'Choose the shape, the number of generations and the paper, then print. The print window can also save it as a PDF.',
    tool: printTool('en'),
    body: `<h2>Fan chart or tree?</h2>
      <p>A <strong>fan chart</strong> fits many people on one sheet and shows empty branches at a glance. A <strong>tree</strong> leaves more room for dates. For 6 generations, use A3. To print on Letter paper, choose A4 and “fit to page” in the print window.</p>
      <h2>What are the numbers for?</h2>
      <p>They are <strong>Ahnentafel</strong> numbers, also called Sosa-Stradonitz. You are number 1. A person’s father has twice their number, and the mother twice plus one: your father is 2, your mother 3, your mother’s father 6.</p>
      <table><thead><tr><th scope="col">Generation</th><th scope="col">Numbers</th><th scope="col">People</th></tr></thead><tbody>
        <tr><th scope="row">Parents</th><td>2 and 3</td><td>2</td></tr><tr><th scope="row">Grandparents</th><td>4 to 7</td><td>4</td></tr>
        <tr><th scope="row">Great-grandparents</th><td>8 to 15</td><td>8</td></tr><tr><th scope="row">Great-great-grandparents</th><td>16 to 31</td><td>16</td></tr>
        <tr><th scope="row">6th generation</th><td>32 to 63</td><td>32</td></tr></tbody></table>
      <h2>Print a tree that is already filled in</h2>
      <p>Enter your family once in Rameau, or <a href="/en/open-gedcom-file">open a GEDCOM file</a>, and the fan chart fills itself in, up to 8 generations. <a href="/arbre/exemple/ancetres/I8?forme=eventail">See an example</a> (in French).</p>`,
  },
};
