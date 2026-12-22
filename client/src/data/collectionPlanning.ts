import collections from './collections.json';
import { COLLECTION_EDITORIAL_SLUGS } from '@shared/collectionSearchSlugs';
type Guide = { q: string; a: string; link?: { href: string; label: string } };

const guides: Record<string, Record<string, Guide[]>> = {
  'villas-with-private-pool': {
    en: [
      { q: 'How do I choose a villa with a pool?', a: 'Start with your dates and group size, then compare bedrooms, outdoor space and location. This collection includes homes with a pool; the individual listing explains whether it is private or shared.' },
      { q: 'Can the pool be heated?', a: 'Heating varies by home and may carry an extra charge. Ask the team to confirm availability, operating dates and the cost for your stay before booking.' },
      { q: 'Where should we stay in northern Portugal?', a: 'Compare the Atlantic coast around Viana do Castelo and Caminha with a quieter countryside base in Minho. Choose the setting that suits your beach days, walks and time together.', link: { href: '/destinations/minho', label: 'Explore Northern Portugal and Minho' } },
    ],
    pt: [
      { q: 'Como escolher uma casa com piscina?', a: 'Comece pelas datas e pelo número de hóspedes, depois compare quartos, espaço exterior e localização. Esta coleção reúne casas com piscina; cada anúncio indica se é privada ou partilhada.' },
      { q: 'É possível aquecer a piscina?', a: 'O aquecimento depende da casa e pode ter um custo adicional. Confirme com a equipa a disponibilidade, a época de funcionamento e o valor para a sua estadia antes de reservar.' },
      { q: 'Onde ficar no Norte de Portugal?', a: 'Compare a costa atlântica de Viana do Castelo e Caminha com uma base mais tranquila no campo, no Minho. Escolha o cenário para os seus dias de praia, caminhadas e tempo em família.', link: { href: '/destinations/minho', label: 'Explorar o Minho e o Norte de Portugal' } },
    ],
  },
  'villas-with-jacuzzi': {
    en: [
      { q: 'What should I check about the jacuzzi or hot tub?', a: 'Check the listing for its location, capacity and whether it is private or shared. Ask the team to confirm operating dates, heating and any extra charge for your stay.' },
      { q: 'Can we add a special dinner?', a: 'A private chef can be requested for selected stays, subject to availability and a separate quote. Share your dates and preferences with the team.', link: { href: '/services/private-chef', label: 'Explore the private chef service' } },
    ],
    pt: [
      { q: 'O que confirmar sobre o jacuzzi?', a: 'Veja no anúncio a localização, a capacidade e se o jacuzzi é privado ou partilhado. Confirme com a equipa a época de funcionamento, o aquecimento e eventuais custos para a sua estadia.' },
      { q: 'Podemos acrescentar um jantar especial?', a: 'Pode pedir um chef privado para estadias selecionadas, sujeito a disponibilidade e orçamento à parte. Partilhe as datas e preferências com a equipa.', link: { href: '/services/private-chef', label: 'Conhecer o serviço de chef privado' } },
    ],
  },
  'beach-villas': {
    en: [
      { q: 'How close are these homes to the beach?', a: 'This collection uses the beach amenities listed for each home. Distance and access vary: check the individual location and ask whether the route is walkable before choosing.' },
      { q: 'Where should we base a beach holiday in the North?', a: 'Explore Viana do Castelo for beach days with city life, or Caminha and Moledo for a base near the river and coast. Match your home to the beach, surf or walking plans you have in mind.', link: { href: '/destinations/caminha', label: 'Discover Caminha and Moledo' } },
    ],
    pt: [
      { q: 'A que distância ficam as casas da praia?', a: 'Esta coleção usa as comodidades de praia indicadas em cada casa. A distância e o acesso variam: confirme a localização e se o percurso pode ser feito a pé antes de escolher.' },
      { q: 'Onde ficar para umas férias de praia no Norte?', a: 'Explore Viana do Castelo para combinar praia e cidade, ou Caminha e Moledo para uma base junto ao rio e à costa. Escolha a casa de acordo com os seus planos de praia, surf e passeios.', link: { href: '/destinations/caminha', label: 'Descobrir Caminha e Moledo' } },
    ],
  },
};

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
  const questions = guides[slug]?.[lang];
  if (!questions) return null;
  return lang === 'pt' ? {
    title: 'Encontre a casa para os seus dias cá',
    help: 'Partilhe as datas e o grupo. A nossa equipa ajuda a escolher a casa e a preparar os detalhes da estadia.',
    contact: 'Ajude-me a escolher', questionsTitle: 'Antes de escolher a sua casa', questions,
  } : {
    title: 'Find the home for your time here',
    help: 'Share your dates and group size. Our local team can help you choose a home and plan the details of your stay.',
    contact: 'Help me choose', questionsTitle: 'Choosing your holiday home', questions,
  };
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
