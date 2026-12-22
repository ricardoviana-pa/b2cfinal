import collections from './collections.json';
import { COLLECTION_EDITORIAL_SLUGS } from '@shared/collectionSearchSlugs';
type Guide = { q: string; a: string; link?: { href: string; label: string } };

export function collectionPlanning(slug: string, lang: string) {
  if ((COLLECTION_EDITORIAL_SLUGS as readonly string[]).includes(slug)) {
    const def = collections.find(c => c.slug === slug);
    const copy = def && (def as unknown as Record<string, { faq?: Guide[] }>)[lang];
    if (!copy?.faq) return null;
    const labels: Record<string, [string, string, string, string]> = {
      en: ['Plan your stay', 'Share your dates and group size; we can help you choose the right home.', 'Help me choose', 'Frequently asked questions'],
      pt: ['Planeie a sua estadia', 'Partilhe as datas e o número de hóspedes; ajudamos a escolher a casa certa.', 'Ajude-me a escolher', 'Perguntas frequentes'],
      es: ['Planifica tu estancia', 'Comparte las fechas y el número de huéspedes; te ayudamos a elegir la casa adecuada.', 'Ayúdame a elegir', 'Preguntas frecuentes'],
      fr: ['Préparez votre séjour', 'Indiquez les dates et le nombre de personnes ; nous vous aidons à choisir la maison adaptée.', 'Aidez-moi à choisir', 'Questions fréquentes'],
      de: ['Planen Sie Ihren Aufenthalt', 'Nennen Sie uns Reisedaten und Gästezahl; wir helfen Ihnen bei der Hauswahl.', 'Hilfe bei der Auswahl', 'Häufig gestellte Fragen'],
      it: ['Organizza il tuo soggiorno', 'Comunicaci date e numero di ospiti; ti aiutiamo a scegliere la casa giusta.', 'Aiutami a scegliere', 'Domande frequenti'],
      nl: ['Plan je verblijf', 'Deel je data en groepsgrootte; we helpen je het juiste huis te kiezen.', 'Help me kiezen', 'Veelgestelde vragen'],
      fi: ['Suunnittele lomasi', 'Kerro päivämäärät ja vierasmäärä; autamme valitsemaan sopivan talon.', 'Auta valitsemaan', 'Usein kysytyt kysymykset'],
      sv: ['Planera din vistelse', 'Ange datum och antal gäster; vi hjälper dig att välja rätt hus.', 'Hjälp mig att välja', 'Vanliga frågor'],
    };
    const [title, help, contact, questionsTitle] = labels[lang] ?? labels.en;
    return { title, help, contact, questionsTitle, questions: copy.faq };
  }
  return null;
}

/** Localized booking-option labels, never an availability or capacity total. */
export function collectionUnitOptionsLabel(language: string, count: number): string | undefined {
  if (count < 1) return undefined;
  const labels: Record<string, [string, string]> = {
    en: ['unit option', 'unit options'], pt: ['opção de unidade', 'opções de unidade'],
    fr: ['option de logement', 'options de logement'], es: ['opción de alojamiento', 'opciones de alojamiento'],
    it: ['opzione di alloggio', 'opzioni di alloggio'], de: ['Unterkunftsoption', 'Unterkunftsoptionen'],
    nl: ['verblijfsoptie', 'verblijfsopties'], fi: ['majoitusvaihtoehto', 'majoitusvaihtoehtoa'],
    sv: ['boendealternativ', 'boendealternativ'],
  };
  const forms = labels[language.split('-')[0]] ?? labels.en;
  return `${count} ${forms[count === 1 ? 0 : 1]}`;
}

/** A capacity filter describes the catalogue, never date availability. */
export function collectionCapacityCopy(language: string, guests: number, minimum: number) {
  const labels: Record<string, { context: string; reset: string }> = {
    en: { context: `Showing homes with capacity for ${guests} guests`, reset: `See all homes for ${minimum}+ guests` },
    pt: { context: `A mostrar casas com capacidade para ${guests} hóspedes`, reset: `Ver todas as casas para ${minimum} ou mais hóspedes` },
    fr: { context: `Maisons pouvant accueillir ${guests} personnes`, reset: `Voir toutes les maisons pour ${minimum} personnes ou plus` },
    es: { context: `Mostrando casas con capacidad para ${guests} huéspedes`, reset: `Ver todas las casas para ${minimum} o más huéspedes` },
    it: { context: `Case che possono ospitare ${guests} persone`, reset: `Vedi tutte le case per ${minimum} o più persone` },
    de: { context: `Häuser mit Platz für ${guests} Gäste`, reset: `Alle Häuser für mindestens ${minimum} Gäste ansehen` },
    nl: { context: `Woningen met ruimte voor ${guests} gasten`, reset: `Bekijk alle woningen voor ${minimum} of meer gasten` },
    sv: { context: `Boenden med plats för ${guests} gäster`, reset: `Se alla boenden för ${minimum} eller fler gäster` },
    fi: { context: `Majoitukset, joihin mahtuu ${guests} vierasta`, reset: `Näytä kaikki majoitukset vähintään ${minimum} vieraalle` },
  };
  return labels[language.toLowerCase().split('-')[0]] ?? labels.en;
}
