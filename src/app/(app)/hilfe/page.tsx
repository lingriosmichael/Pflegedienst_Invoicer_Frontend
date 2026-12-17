import Link from "next/link";
import type { ReactNode } from "react";

import { closingHref } from "@/lib/billing-month";
import { PageHeader } from "@/components/ui/page-header";

// Audit X5. Built from the staff guide docs/staff/MONAT_UND_RECHNUNGEN_KURZANLEITUNG.md
// (17 Dec 2026). Keep both in step when a screen changes. Words: glossary-de.md.

const link = "font-medium text-primary underline-offset-4 hover:underline";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titel`} className="panel scroll-mt-20 px-5 py-5 sm:px-6 lg:scroll-mt-8">
      <h2 id={`${id}-titel`} className="text-section font-semibold text-text-primary">
        {title}
      </h2>
      <div className="mt-3 flex max-w-[72ch] flex-col gap-3 text-body text-text-primary [&_li]:pl-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

const TERMS: [string, string][] = [
  ["Abrechnungsmonat", "Der Monat der Abrechnungsdatei, die Sie bearbeiten. Im Dezember rechnen Sie in der Regel den November ab."],
  ["Abrechnungsdatei", "Die PDF-Datei des Rechenzentrums (RZH) für einen Monat. Sie laden sie in Schritt 1 hoch."],
  ["Eintrag", "Eine Leistung eines Patienten aus der Abrechnungsdatei. „Übernommen“ heißt: in der App gespeichert."],
  ["Absetzung", "Das Rechenzentrum hat für eine Entlastungsleistung weniger bezahlt. Sie entscheiden im RZH-Abgleich, ob der Patient den Betrag selbst zahlt."],
  ["Rechnungsentwurf", "Eine Rechnung, die noch keine Rechnungsnummer hat. Sie können sie noch ändern."],
  ["Rechnung ausstellen", "Die Rechnung bekommt eine feste Rechnungsnummer und ein PDF. Das lässt sich nicht rückgängig machen."],
  ["Rechnungsbetrag", "Der Betrag auf dem PDF: was der Patient zahlt, einschließlich 40,00 € Leistungspaket, wenn es berechnet wird."],
  ["Leistungspaket", "Die Pauschale von 40,00 € im Monat. Ob und ab wann sie berechnet wird, steht beim Patienten."],
  ["PDF veraltet", "Die Leistungen wurden nach dem Ausstellen geändert. Erstellen Sie das PDF neu; die Rechnungsnummer bleibt."],
  ["Versendet / Bezahlt", "Versendete und bezahlte Rechnungen lassen sich in der App nicht mehr ändern."],
  ["Storniert", "Die Rechnung gilt nicht mehr. Sie bleibt mit Nummer und PDF in der Liste; eine Stornorechnung hebt sie auf."],
  ["Stornorechnung", "Eigene Rechnung mit der nächsten Nummer und dem negativen Betrag der stornierten Rechnung."],
  ["Korrigierte Rechnung", "Neue Rechnung mit den Leistungen der stornierten Rechnung. Sie wird geprüft und dann mit neuer Nummer ausgestellt."],
];

export default function HelpPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Hilfe"
        description="Kurzanleitung für die monatliche Abrechnung: was in welcher Reihenfolge zu tun ist."
      />

      <nav aria-label="Inhalt" className="flex flex-wrap gap-x-4 gap-y-1 text-table">
        <a href="#monat" className={link}>Monat abschließen</a>
        <a href="#rechnungen" className={link}>Rechnungen</a>
        <a href="#patienten" className={link}>Patienten</a>
        <a href="#begriffe" className={link}>Wichtige Begriffe</a>
        <a href="#fragen" className={link}>Wenn etwas nicht klappt</a>
      </nav>

      <Section id="monat" title="1. Monat abschließen (einmal im Monat)">
        <p>
          Öffnen Sie im Menü <Link href={closingHref(null)} className={link}>Monat abschließen</Link>. Oben wählen Sie
          den <strong>Abrechnungsmonat</strong>, normalerweise den Vormonat. Darunter stehen vier Schritte, die Sie von oben
          nach unten abarbeiten.
        </p>
        <ol className="flex flex-col gap-2">
          <li>
            <strong>Import:</strong> die Abrechnungsdatei des Monats hochladen, dann <strong>Alle importieren</strong>. Sie
            sehen für jede Abrechnungsart, was übernommen wurde und was nicht. Kommt der Monat in zwei Dateien, laden Sie
            die zweite mit <strong>Weitere Datei hochladen</strong> dazu. Dateien laden Sie nur hier hoch.
          </li>
          <li>
            <strong>RZH prüfen:</strong> zeigt die Absetzungen des Monats einzeln, jeweils mit dem Vorschlag der App als
            grünem Knopf und den anderen Antworten als Links. Die App bestätigt nichts von selbst; erst Ihr Klick zählt.{" "}
            <strong>Überspringen</strong> legt eine Absetzung ans Ende. Sie können auch ohne diesen Schritt weitermachen.
          </li>
          <li>
            <strong>Leistungen korrigieren:</strong> Liste aller Rechnungsentwürfe des Monats mit Betrag. Über{" "}
            <strong>Leistungen bearbeiten</strong> ändern Sie Mengen oder entfernen eine Leistung. Wenn alles stimmt:{" "}
            <strong>Weiter</strong>.
          </li>
          <li>
            <strong>Rechnungen ausstellen:</strong> zeigt Anzahl und Summe. Nach <strong>Rechnungen ausstellen</strong> fragt
            die App noch einmal nach. Erst dann bekommt jede Rechnung ihre feste Rechnungsnummer und ein PDF.{" "}
            <strong>Das lässt sich nicht rückgängig machen.</strong> Wenn bei einzelnen Rechnungen etwas schiefgeht, bleibt
            die Liste stehen und Sie können sie erneut ausstellen. Die Nummer bleibt dabei gleich.
          </li>
        </ol>
        <p>Freigegebene Entlastungsrechnungen stellen Sie im RZH-Abgleich aus. Schritt 4 zeigt dafür einen Hinweis mit Link.</p>
      </Section>

      <Section id="rechnungen" title="2. Rechnungen (die Liste)">
        <p>
          Unter <Link href="/rechnungen" className={link}>Rechnungen</Link> finden Sie alle Rechnungen eines Monats oder
          aller Monate.
        </p>
        <ul className="flex flex-col gap-1.5">
          <li>
            <strong>Filtern:</strong> nach Monat, Status (die Zahl zeigt, wie viele es sind), Art und Suche.
          </li>
          <li>
            <strong>Suchen:</strong> ein Name, z.&nbsp;B. „Muster“, oder eine Rechnungsnummer nur aus Ziffern, z.&nbsp;B.
            „900033“. Eine Nummer wird in allen Monaten gesucht, egal welcher Status gerade ausgewählt ist.
          </li>
          <li>
            <strong>Nur Rechnungen</strong> (an): blendet aus, was keine Rechnung an den Patienten ist, z.&nbsp;B. „Von der
            Kasse gedeckt“.
          </li>
          <li>
            <strong>Als versendet markieren:</strong> Häkchen setzen, dann in der grünen Leiste{" "}
            <strong>Als versendet markieren</strong>. Das Datum ist auf heute vorgewählt.
          </li>
          <li>
            <strong>Eine Rechnung stornieren:</strong> in der Zeile <strong>⋯ → Stornieren</strong>, Grund eingeben. Es
            entsteht eine Stornorechnung mit neuer Nummer. Danach <strong>Korrigierte Rechnung ausstellen</strong>:
            Leistungen prüfen, dann <strong>Ausstellen</strong>. Bezahlte Rechnungen können noch nicht storniert werden.
          </li>
          <li>
            <strong>Eine Zahlung eintragen:</strong> in der Zeile <strong>⋯ → Als bezahlt markieren</strong> (nur bei
            versendeten Rechnungen). Immer eine Rechnung auf einmal.
          </li>
          <li>
            <strong>PDFs herunterladen (ZIP)</strong> und <strong>Sammeldruck (PDF)</strong>: erst Häkchen setzen, dann
            erscheinen die Knöpfe in der grünen Leiste. Der Sammeldruck ist zum Ausdrucken; die Datei enthält Rechnungen
            mehrerer Patienten, bitte nicht per E-Mail weitergeben.
          </li>
          <li>
            <strong>Liste exportieren (CSV):</strong> die gefilterte Liste für Excel.
          </li>
        </ul>
        <p>
          <strong>Gelb: „PDF veraltet“.</strong> Sie haben die Leistungen einer ausgestellten Rechnung geändert. Klicken Sie
          in der Zeile auf <strong>PDF neu erstellen</strong>. Die Rechnungsnummer bleibt gleich; das Rechnungsdatum auf dem
          neuen PDF ist das heutige Datum.
        </p>
        <p>
          <strong>Entwürfe</strong> werden nie direkt aus der Liste ausgestellt, sondern in Schritt 4 von „Monat
          abschließen“.
        </p>
      </Section>

      <Section id="patienten" title="3. Patienten">
        <p>
          Unter <Link href="/patients" className={link}>Patienten</Link> ändern Sie Adresse, Pflegegrad und das
          Leistungspaket. Beim Leistungspaket wählen Sie den Monat, ab dem es berechnet wird. Fehlt dieser Startmonat, können
          die Rechnungen des Monats nicht ausgestellt werden; die App sagt Ihnen dann, bei welchen Patienten.
        </p>
        <p>
          Über <strong>Rechnungen ansehen</strong> beim Patienten kommen Sie zu seinen Rechnungen.
        </p>
      </Section>

      <Section id="begriffe" title="4. Wichtige Begriffe">
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(10rem,auto)_1fr]">
          {TERMS.map(([term, text]) => (
            <div key={term} className="contents">
              <dt className="font-semibold">{term}</dt>
              <dd className="text-text-secondary">{text}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="fragen" title="5. Wenn etwas nicht klappt">
        <ul className="flex flex-col gap-1.5">
          <li>Fehler und Ergebnisse stehen direkt auf der Seite, an der Stelle, an der Sie gerade arbeiten.</li>
          <li>
            Bei <strong>Erneut versuchen</strong> passiert nichts doppelt: bereits übernommene Einträge werden erkannt, und
            vergebene Rechnungsnummern bleiben erhalten.
          </li>
          <li>Wenn ein Fehler wiederkommt, wenden Sie sich an die Systembetreuung. Nennen Sie den Monat und die Seite.</li>
        </ul>
      </Section>
    </div>
  );
}
