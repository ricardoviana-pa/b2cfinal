/** Regional search copy used by both the destination page and server metadata.
 *  Existing long-form travel guides and URLs stay intact. The catalogue
 *  determines which homes and services are actually available. */
import type { Destination } from '../client/src/lib/types';

export const DESTINATION_SEARCH_SLUGS = [
  'minho', 'viana-do-castelo', 'caminha', 'esposende', 'porto',
  'douro', 'lisbon', 'alentejo', 'algarve',
] as const;
type Slug = typeof DESTINATION_SEARCH_SLUGS[number];
type Row = readonly [title: string, description: string, question: string];
type Rows = Record<Slug, Row>;
type Lang = 'en' | 'pt' | 'es' | 'fr' | 'de' | 'it' | 'nl' | 'fi' | 'sv';

// The title also provides a localized heading for the homes section.
const COPY: Record<Lang, Rows> = {
  en: {
    minho: ['Luxury Villas & Country Estates in Minho', 'Explore luxury villas, country estates and coastal holiday homes in Minho, Northern Portugal. Compare locations, features and availability.', 'How do I choose a country estate or coastal villa in Minho?'],
    'viana-do-castelo': ['Luxury Villas & Holiday Homes in Viana do Castelo', 'Find villas and holiday homes in Viana do Castelo, from the city to Cabedelo and the northern coast. Compare bedrooms, pools and sea views.', 'Can I find a villa with a pool or sea views in Viana do Castelo?'],
    caminha: ['Holiday Homes & Villas in Caminha', 'Explore holiday homes in Caminha and Moledo. Compare coastal locations, space and availability for a stay near the Minho estuary.', 'What should I check when renting a holiday home near Moledo beach?'],
    esposende: ['Holiday Homes in Esposende: Coast & River', 'Plan a holiday in Esposende, between the Atlantic and the Cávado. Explore local and nearby homes and check dates and guest capacity.', 'How can I check whether a home is in Esposende or nearby?'],
    porto: ['Porto Holiday Homes & Villas Near Porto', 'Compare city holiday homes in Porto and villas in the surrounding region. Plan a stay around the city, Atlantic coast and Northern Portugal.', 'Can I rent a private villa near Porto for a larger group?'],
    douro: ['Douro Valley Luxury Villa Rentals', 'Explore luxury villa rentals and private estates in the Douro Valley. Compare river views, rural locations and the options for private dining.', 'Can I arrange a private chef at a villa in the Douro Valley?'],
    lisbon: ['Luxury Villas & Holiday Homes in Lisbon', 'Explore villas and holiday homes in the Lisbon region, including Cascais and the surrounding coast. Compare locations and availability.', 'How can I choose a villa base for a family holiday near Lisbon?'],
    alentejo: ['Luxury Villas in Comporta & Alentejo', 'Explore luxury villas and private homes in Comporta and Alentejo, from the Atlantic coast to the countryside. Check each home’s beach access.', 'Can I arrange private dining at a villa in Comporta or Alentejo?'],
    algarve: ['Luxury Villa Rentals in the Algarve', 'Explore luxury villas and private holiday homes in the Algarve. Compare coastal locations, pools, beach access and options for private dining.', 'Can I arrange a private chef at a luxury villa in the Algarve?'],
  },
  pt: {
    minho: ['Villas de luxo e quintas no Minho', 'Descubra villas de luxo, quintas e casas de férias na costa do Minho, no Norte de Portugal. Compare localizações, comodidades e disponibilidade.', 'Como escolher uma quinta ou uma villa junto à costa no Minho?'],
    'viana-do-castelo': ['Villas de luxo e casas de férias em Viana do Castelo', 'Descubra villas e casas de férias em Viana do Castelo, da cidade ao Cabedelo e à costa norte. Compare quartos, piscinas e vistas de mar.', 'Posso encontrar uma villa com piscina ou vista mar em Viana do Castelo?'],
    caminha: ['Casas de férias e villas em Caminha', 'Descubra casas de férias em Caminha e Moledo. Compare localizações costeiras, espaço e disponibilidade para uma estadia perto do estuário do Minho.', 'O que devo verificar ao reservar uma casa perto da praia de Moledo?'],
    esposende: ['Casas de férias em Esposende: mar e rio', 'Planeie férias em Esposende, entre o Atlântico e o Cávado. Consulte casas na zona e arredores, as datas e a capacidade de cada alojamento.', 'Como saber se uma casa fica em Esposende ou nos arredores?'],
    porto: ['Casas de férias no Porto e villas nos arredores', 'Compare casas de férias na cidade do Porto e villas na região. Planeie a sua estadia entre a cidade, o Atlântico e o Norte de Portugal.', 'Posso reservar uma villa privada perto do Porto para um grupo grande?'],
    douro: ['Villas de luxo e quintas para alugar no Douro', 'Descubra villas de luxo e quintas privadas no Douro. Compare vistas sobre o rio, localizações rurais e opções de refeições privadas.', 'É possível contratar um chef privado numa villa no Douro?'],
    lisbon: ['Villas de luxo e casas de férias em Lisboa', 'Descubra villas e casas de férias na região de Lisboa, incluindo Cascais e a costa. Compare localizações e disponibilidade.', 'Como escolher uma villa para férias em família perto de Lisboa?'],
    alentejo: ['Villas de luxo na Comporta e no Alentejo', 'Descubra villas de luxo e casas privadas na Comporta e no Alentejo, da costa atlântica ao interior. Verifique o acesso à praia de cada casa.', 'Posso organizar refeições privadas numa villa na Comporta ou no Alentejo?'],
    algarve: ['Villas de luxo para alugar no Algarve', 'Descubra villas de luxo e casas de férias privadas no Algarve. Compare localizações, piscinas, acesso à praia e opções de refeições privadas.', 'É possível contratar um chef privado numa villa de luxo no Algarve?'],
  },
  es: {
    minho: ['Villas de lujo y fincas privadas en el Minho', 'Descubre villas de lujo, fincas y casas vacacionales en la costa del Minho, al norte de Portugal. Compara ubicaciones, servicios y disponibilidad.', '¿Cómo elegir una finca rural o una villa costera en el Minho?'],
    'viana-do-castelo': ['Villas de lujo y casas vacacionales en Viana do Castelo', 'Descubre villas y casas vacacionales en Viana do Castelo, desde la ciudad hasta Cabedelo y la costa norte. Compara dormitorios, piscinas y vistas.', '¿Hay villas con piscina o vistas al mar en Viana do Castelo?'],
    caminha: ['Casas vacacionales y villas en Caminha', 'Explora casas vacacionales en Caminha y Moledo. Compara ubicaciones costeras, espacio y disponibilidad cerca del estuario del Miño.', '¿Qué debo comprobar al alquilar una casa cerca de la playa de Moledo?'],
    esposende: ['Casas vacacionales en Esposende: costa y río', 'Planea tus vacaciones en Esposende, entre el Atlántico y el Cávado. Consulta alojamientos en la zona y alrededores, fechas y capacidad.', '¿Cómo saber si una casa está en Esposende o en sus alrededores?'],
    porto: ['Casas vacacionales en Oporto y villas cercanas', 'Compara casas vacacionales en la ciudad de Oporto y villas en la región. Planea tu estancia entre la ciudad, el Atlántico y el norte de Portugal.', '¿Puedo alquilar una villa privada cerca de Oporto para un grupo grande?'],
    douro: ['Alquiler de villas de lujo en el valle del Duero', 'Descubre villas de lujo y fincas privadas en el valle del Duero. Compara vistas al río, ubicaciones rurales y opciones de comidas privadas.', '¿Puedo contratar un chef privado en una villa del valle del Duero?'],
    lisbon: ['Villas de lujo y casas vacacionales en Lisboa', 'Explora villas y casas vacacionales en la región de Lisboa, incluyendo Cascais y su costa. Compara ubicaciones y disponibilidad.', '¿Cómo elegir una villa para unas vacaciones familiares cerca de Lisboa?'],
    alentejo: ['Villas de lujo en Comporta y el Alentejo', 'Explora villas de lujo y casas privadas en Comporta y el Alentejo, desde la costa atlántica hasta el interior. Comprueba el acceso a la playa.', '¿Puedo organizar comidas privadas en una villa de Comporta o del Alentejo?'],
    algarve: ['Alquiler de villas de lujo en el Algarve', 'Explora villas de lujo y casas vacacionales privadas en el Algarve. Compara ubicaciones, piscinas, acceso a la playa y opciones de comidas privadas.', '¿Puedo contratar un chef privado en una villa de lujo del Algarve?'],
  },
  fr: {
    minho: ['Villas de luxe et domaines privés dans le Minho', 'Découvrez des villas de luxe, domaines et maisons de vacances sur la côte du Minho, au nord du Portugal. Comparez les lieux et disponibilités.', 'Comment choisir un domaine ou une villa sur la côte du Minho ?'],
    'viana-do-castelo': ['Villas de luxe et locations à Viana do Castelo', 'Découvrez villas et maisons de vacances à Viana do Castelo, du centre à Cabedelo et à la côte nord. Comparez chambres, piscines et vues mer.', 'Puis-je trouver une villa avec piscine ou vue mer à Viana do Castelo ?'],
    caminha: ['Maisons de vacances et villas à Caminha', 'Découvrez des maisons de vacances à Caminha et Moledo. Comparez les emplacements et disponibilités près de l’estuaire du Minho.', 'Que vérifier avant de louer une maison près de la plage de Moledo ?'],
    esposende: ['Maisons de vacances à Esposende', 'Préparez vos vacances à Esposende, entre l’Atlantique et le Cávado. Consultez les maisons locales et alentour, leurs dates et capacités.', 'Comment savoir si une maison se trouve à Esposende ou dans les environs ?'],
    porto: ['Maisons de vacances à Porto et villas alentour', 'Comparez les maisons de vacances à Porto et les villas des environs. Préparez votre séjour entre ville, Atlantique et nord du Portugal.', 'Puis-je louer une villa privée près de Porto pour un grand groupe ?'],
    douro: ['Location de villas de luxe dans la vallée du Douro', 'Découvrez villas de luxe et domaines privés dans la vallée du Douro. Comparez les vues sur le fleuve, les lieux et les options de repas privés.', 'Puis-je réserver un chef privé dans une villa de la vallée du Douro ?'],
    lisbon: ['Villas de luxe et locations de vacances à Lisbonne', 'Découvrez des villas et maisons de vacances dans la région de Lisbonne, dont Cascais et le littoral. Comparez lieux et disponibilités.', 'Comment choisir une villa pour des vacances en famille près de Lisbonne ?'],
    alentejo: ['Villas de luxe à Comporta et dans l’Alentejo', 'Découvrez villas de luxe et maisons privées à Comporta et dans l’Alentejo, de la côte atlantique à la campagne. Vérifiez l’accès à la plage.', 'Puis-je organiser des repas privés dans une villa à Comporta ou dans l’Alentejo ?'],
    algarve: ['Location de villas de luxe en Algarve', 'Découvrez les villas de luxe et maisons de vacances en Algarve. Comparez les emplacements, piscines, accès aux plages et options de repas privés.', 'Puis-je réserver un chef privé dans une villa de luxe en Algarve ?'],
  },
  de: {
    minho: ['Luxusvillen und Landgüter im Minho', 'Entdecken Sie Luxusvillen, Landgüter und Ferienhäuser an der Küste im Minho, Nordportugal. Vergleichen Sie Lage, Ausstattung und Verfügbarkeit.', 'Wie finde ich ein Landgut oder eine Villa an der Küste im Minho?'],
    'viana-do-castelo': ['Luxusvillen und Ferienhäuser in Viana do Castelo', 'Entdecken Sie Villen und Ferienhäuser in Viana do Castelo, von der Stadt bis Cabedelo und zur Nordküste. Vergleichen Sie Zimmer, Pools und Meerblick.', 'Gibt es Villen mit Pool oder Meerblick in Viana do Castelo?'],
    caminha: ['Ferienhäuser und Villen in Caminha', 'Entdecken Sie Ferienhäuser in Caminha und Moledo. Vergleichen Sie Küstenlage, Platz und Verfügbarkeit nahe der Minho-Mündung.', 'Was sollte ich bei der Buchung eines Ferienhauses nahe dem Strand von Moledo prüfen?'],
    esposende: ['Ferienhäuser in Esposende: Küste und Fluss', 'Planen Sie Ihren Urlaub in Esposende zwischen Atlantik und Cávado. Entdecken Sie Häuser vor Ort und in der Umgebung und prüfen Sie Reisedaten.', 'Wie erkenne ich, ob ein Ferienhaus in Esposende oder in der Umgebung liegt?'],
    porto: ['Ferienhäuser in Porto und Villen in der Umgebung', 'Vergleichen Sie Ferienhäuser in Porto und Villen in der Region. Planen Sie Ihren Aufenthalt zwischen Stadt, Atlantik und Nordportugal.', 'Kann ich eine private Villa bei Porto für eine größere Gruppe mieten?'],
    douro: ['Luxusvillen im Douro-Tal mieten', 'Entdecken Sie Luxusvillen und private Landgüter im Douro-Tal. Vergleichen Sie Flussblick, ländliche Lage und Möglichkeiten für private Mahlzeiten.', 'Kann ich einen Privatkoch in einer Villa im Douro-Tal buchen?'],
    lisbon: ['Luxusvillen und Ferienhäuser in Lissabon', 'Entdecken Sie Villen und Ferienhäuser in der Region Lissabon mit Cascais und der Küste. Vergleichen Sie Lage und Verfügbarkeit.', 'Wie finde ich eine Villa für den Familienurlaub bei Lissabon?'],
    alentejo: ['Luxusvillen in Comporta und im Alentejo', 'Entdecken Sie Luxusvillen und private Häuser in Comporta und im Alentejo, von der Atlantikküste bis ins Landesinnere. Prüfen Sie den Strandzugang.', 'Kann ich private Mahlzeiten in einer Villa in Comporta oder im Alentejo organisieren?'],
    algarve: ['Luxusvillen an der Algarve mieten', 'Entdecken Sie Luxusvillen und private Ferienhäuser an der Algarve. Vergleichen Sie Lage, Pools, Strandzugang und Optionen für private Mahlzeiten.', 'Kann ich einen Privatkoch in einer Luxusvilla an der Algarve buchen?'],
  },
  it: {
    minho: ['Ville di lusso e tenute private nel Minho', 'Scopri ville di lusso, tenute e case vacanza sulla costa del Minho, nel nord del Portogallo. Confronta posizione, servizi e disponibilità.', 'Come scegliere una tenuta di campagna o una villa sulla costa del Minho?'],
    'viana-do-castelo': ['Ville di lusso e case vacanza a Viana do Castelo', 'Scopri ville e case vacanza a Viana do Castelo, dal centro a Cabedelo e alla costa nord. Confronta camere, piscine e vista mare.', 'Posso trovare una villa con piscina o vista mare a Viana do Castelo?'],
    caminha: ['Case vacanza e ville a Caminha', 'Scopri case vacanza a Caminha e Moledo. Confronta posizione sulla costa, spazio e disponibilità vicino all’estuario del Minho.', 'Cosa verificare prima di affittare una casa vicino alla spiaggia di Moledo?'],
    esposende: ['Case vacanza a Esposende: mare e fiume', 'Organizza la tua vacanza a Esposende, tra Atlantico e Cávado. Esplora le case in zona e nei dintorni, le date e la capienza.', 'Come sapere se una casa si trova a Esposende o nei dintorni?'],
    porto: ['Case vacanza a Porto e ville nei dintorni', 'Confronta case vacanza nella città di Porto e ville nella regione. Organizza il soggiorno tra città, Atlantico e nord del Portogallo.', 'Posso affittare una villa privata vicino a Porto per un gruppo numeroso?'],
    douro: ['Affitto di ville di lusso nella valle del Douro', 'Scopri ville di lusso e tenute private nella valle del Douro. Confronta vista sul fiume, posizione rurale e opzioni per pranzi e cene private.', 'Posso prenotare uno chef privato in una villa nella valle del Douro?'],
    lisbon: ['Ville di lusso e case vacanza a Lisbona', 'Scopri ville e case vacanza nella regione di Lisbona, tra cui Cascais e la costa. Confronta posizione e disponibilità.', 'Come scegliere una villa per una vacanza in famiglia vicino a Lisbona?'],
    alentejo: ['Ville di lusso a Comporta e nell’Alentejo', 'Scopri ville di lusso e case private a Comporta e nell’Alentejo, dalla costa atlantica alla campagna. Verifica l’accesso alla spiaggia.', 'Posso organizzare pranzi o cene private in una villa a Comporta o nell’Alentejo?'],
    algarve: ['Affitto di ville di lusso in Algarve', 'Scopri ville di lusso e case vacanza private in Algarve. Confronta posizione, piscine, accesso alla spiaggia e opzioni per pasti privati.', 'Posso prenotare uno chef privato in una villa di lusso in Algarve?'],
  },
  nl: {
    minho: ['Luxe villa’s en landgoederen in Minho', 'Ontdek luxe villa’s, landgoederen en vakantiehuizen aan de kust van Minho in Noord-Portugal. Vergelijk ligging, voorzieningen en beschikbaarheid.', 'Hoe kies ik een landgoed of een villa aan de kust van Minho?'],
    'viana-do-castelo': ['Luxe villa’s en vakantiehuizen in Viana do Castelo', 'Ontdek villa’s en vakantiehuizen in Viana do Castelo, van de stad tot Cabedelo en de noordkust. Vergelijk slaapkamers, zwembaden en uitzicht.', 'Kan ik een villa met zwembad of zeezicht vinden in Viana do Castelo?'],
    caminha: ['Vakantiehuizen en villa’s in Caminha', 'Ontdek vakantiehuizen in Caminha en Moledo. Vergelijk ligging aan de kust, ruimte en beschikbaarheid bij de monding van de Minho.', 'Waar moet ik op letten bij het huren van een huis bij het strand van Moledo?'],
    esposende: ['Vakantiehuizen in Esposende: kust en rivier', 'Plan uw vakantie in Esposende tussen de Atlantische Oceaan en de Cávado. Bekijk huizen in de plaats en omgeving, reisdata en capaciteit.', 'Hoe weet ik of een vakantiehuis in Esposende of in de omgeving ligt?'],
    porto: ['Vakantiehuizen in Porto en villa’s in de omgeving', 'Vergelijk vakantiehuizen in Porto en villa’s in de regio. Plan uw verblijf tussen de stad, de Atlantische kust en Noord-Portugal.', 'Kan ik een privévilla bij Porto huren voor een grotere groep?'],
    douro: ['Luxe villa’s huren in de Dourovallei', 'Ontdek luxe villa’s en privélandgoederen in de Dourovallei. Vergelijk uitzicht op de rivier, landelijke ligging en mogelijkheden voor privédiners.', 'Kan ik een privéchef regelen in een villa in de Dourovallei?'],
    lisbon: ['Luxe villa’s en vakantiehuizen in Lissabon', 'Ontdek villa’s en vakantiehuizen in de regio Lissabon, waaronder Cascais en de kust. Vergelijk ligging en beschikbaarheid.', 'Hoe kies ik een villa voor een gezinsvakantie bij Lissabon?'],
    alentejo: ['Luxe villa’s in Comporta en Alentejo', 'Ontdek luxe villa’s en privéhuizen in Comporta en Alentejo, van de Atlantische kust tot het platteland. Controleer de toegang tot het strand.', 'Kan ik privédiners regelen in een villa in Comporta of Alentejo?'],
    algarve: ['Luxe villa’s huren in de Algarve', 'Ontdek luxe villa’s en particuliere vakantiehuizen in de Algarve. Vergelijk ligging, zwembaden, toegang tot het strand en opties voor privédiners.', 'Kan ik een privéchef regelen in een luxe villa in de Algarve?'],
  },
  fi: {
    minho: ['Luksushuvilat ja yksityiset tilat Minhossa', 'Tutustu Pohjois-Portugalin Minhon luksushuviloihin, maatiloihin ja rannikon loma-asuntoihin. Vertaile sijaintia, varusteita ja saatavuutta.', 'Miten valitsen maaseutukohteen tai rannikkohuvilan Minhossa?'],
    'viana-do-castelo': ['Luksushuvilat ja loma-asunnot Viana do Castelossa', 'Tutustu Viana do Castelon huviloihin ja loma-asuntoihin keskustasta Cabedeloon ja pohjoisrannikolle. Vertaile huoneita, altaita ja maisemia.', 'Voinko löytää huvilan, jossa on uima-allas tai merinäköala Viana do Castelossa?'],
    caminha: ['Loma-asunnot ja huvilat Caminhassa', 'Tutustu Caminhan ja Moledon loma-asuntoihin. Vertaile rannikon sijainteja, tilaa ja saatavuutta lähellä Minhojoen suistoa.', 'Mitä kannattaa tarkistaa vuokrattaessa loma-asuntoa Moledon rannan läheltä?'],
    esposende: ['Loma-asunnot Esposendessa: rannikko ja joki', 'Suunnittele loma Esposendessa Atlantin ja Cávadojoen välissä. Tutustu lähialueen loma-asuntoihin, päivämääriin ja majoituskapasiteettiin.', 'Miten tarkistan, sijaitseeko loma-asunto Esposendessa vai lähialueella?'],
    porto: ['Loma-asunnot Portossa ja huvilat lähialueella', 'Vertaile Porton kaupungin loma-asuntoja ja alueen huviloita. Suunnittele loma kaupungin, Atlantin rannikon ja Pohjois-Portugalin ympärille.', 'Voinko vuokrata yksityishuvilan Porton läheltä suurelle ryhmälle?'],
    douro: ['Vuokraa luksushuvila Douron laaksosta', 'Tutustu Douron laakson luksushuviloihin ja yksityisiin tiloihin. Vertaile jokimaisemia, maaseudun sijainteja ja yksityisiä ruokailuvaihtoehtoja.', 'Voinko varata yksityiskokin Douron laakson huvilaan?'],
    lisbon: ['Luksushuvilat ja loma-asunnot Lissabonissa', 'Tutustu Lissabonin alueen huviloihin ja loma-asuntoihin, myös Cascaisissa ja rannikolla. Vertaile sijainteja ja saatavuutta.', 'Miten valitsen huvilan perhelomalle Lissabonin lähistöllä?'],
    alentejo: ['Luksushuvilat Comportassa ja Alentejossa', 'Tutustu Comportan ja Alentejon luksushuviloihin ja yksityisiin koteihin Atlantin rannikolta maaseudulle. Tarkista kulkuyhteys rannalle.', 'Voinko järjestää yksityisruokailun Comportan tai Alentejon huvilassa?'],
    algarve: ['Vuokraa luksushuvila Algarvesta', 'Tutustu Algarven luksushuviloihin ja yksityisiin loma-asuntoihin. Vertaile sijainteja, uima-altaita, rantayhteyksiä ja ruokailuvaihtoehtoja.', 'Voinko varata yksityiskokin Algarven luksushuvilaan?'],
  },
  sv: {
    minho: ['Lyxvillor och lantgårdar i Minho', 'Upptäck lyxvillor, privata lantgårdar och semesterhus vid Minhos kust i norra Portugal. Jämför läge, bekvämligheter och tillgänglighet.', 'Hur väljer jag en lantgård eller en villa vid Minhos kust?'],
    'viana-do-castelo': ['Lyxvillor och semesterhus i Viana do Castelo', 'Upptäck villor och semesterhus i Viana do Castelo, från staden till Cabedelo och nordkusten. Jämför sovrum, pooler och havsutsikt.', 'Kan jag hitta en villa med pool eller havsutsikt i Viana do Castelo?'],
    caminha: ['Semesterhus och villor i Caminha', 'Upptäck semesterhus i Caminha och Moledo. Jämför kustlägen, utrymme och tillgänglighet nära Minhoflodens mynning.', 'Vad bör jag kontrollera när jag hyr ett hus nära stranden i Moledo?'],
    esposende: ['Semesterhus i Esposende: kust och flod', 'Planera en semester i Esposende mellan Atlanten och Cávadofloden. Se hus i området och omgivningarna, resedatum och gästkapacitet.', 'Hur vet jag om ett hus ligger i Esposende eller i närheten?'],
    porto: ['Semesterhus i Porto och villor i närheten', 'Jämför semesterhus i Porto och villor i regionen. Planera din vistelse mellan staden, Atlantkusten och norra Portugal.', 'Kan jag hyra en privat villa nära Porto för en större grupp?'],
    douro: ['Hyr lyxvillor i Dourodalen', 'Upptäck lyxvillor och privata gårdar i Dourodalen. Jämför flodutsikt, landsbygdslägen och möjligheter till privata måltider.', 'Kan jag boka en privat kock i en villa i Dourodalen?'],
    lisbon: ['Lyxvillor och semesterhus i Lissabon', 'Upptäck villor och semesterhus i Lissabonregionen, inklusive Cascais och kusten. Jämför lägen och tillgänglighet.', 'Hur väljer jag en villa för en familjesemester nära Lissabon?'],
    alentejo: ['Lyxvillor i Comporta och Alentejo', 'Upptäck lyxvillor och privata hus i Comporta och Alentejo, från Atlantkusten till landsbygden. Kontrollera tillgången till stranden.', 'Kan jag ordna privata måltider i en villa i Comporta eller Alentejo?'],
    algarve: ['Hyr lyxvillor i Algarve', 'Upptäck lyxvillor och privata semesterhus i Algarve. Jämför lägen, pooler, strandåtkomst och möjligheter till privata måltider.', 'Kan jag boka en privat kock i en lyxvilla i Algarve?'],
  },
};

type AnswerKind = 'location' | 'pool' | 'beach' | 'group' | 'chef';
const KIND: Record<Slug, AnswerKind> = {
  minho: 'location', 'viana-do-castelo': 'pool', caminha: 'beach',
  esposende: 'location', porto: 'group', douro: 'chef', lisbon: 'group',
  alentejo: 'chef', algarve: 'chef',
};
const ANSWERS: Record<Lang, Record<AnswerKind, string>> = {
  en: {
    location: 'Check the exact locality on each property page before booking. Compare bedrooms, access to the coast and travel times to the places you want to visit. Nearby regional alternatives may be outside the town itself.',
    pool: 'Each property page lists its facilities and location. Look for sea views and pools, confirm whether they are private or shared, and check if heating is offered for your dates.',
    beach: 'Check the property map and the route to the beach rather than assuming direct access. Compare bedrooms, facilities and parking, and enter your dates and number of guests to check availability.',
    group: 'Compare maximum guest capacity, bedroom layouts, dining space and the exact location. Homes outside the city may require a car or arranged transport. Check availability and conditions for your group before booking.',
    chef: 'Portugal Active can help arrange a private chef or other dining experiences by advance request, subject to location, availability and the home’s facilities. Services are not automatically included; ask for a confirmed proposal and price.',
  },
  pt: {
    location: 'Confirme a localidade exata na página de cada propriedade antes de reservar. Compare quartos, acesso à costa e tempo de viagem até aos locais que pretende visitar. As alternativas regionais podem ficar fora da própria vila ou cidade.',
    pool: 'A página de cada casa apresenta as comodidades e a localização. Procure vistas de mar e piscinas, confirme se são privadas ou partilhadas e se existe aquecimento nas suas datas.',
    beach: 'Consulte a localização da casa e o percurso até à praia, sem presumir acesso direto. Compare quartos, comodidades e estacionamento e indique as datas e os hóspedes para verificar disponibilidade.',
    group: 'Compare a capacidade máxima, a distribuição dos quartos, o espaço de refeições e a localização exata. Casas fora da cidade podem exigir carro ou transporte organizado. Confirme disponibilidade e condições para o seu grupo.',
    chef: 'A Portugal Active pode ajudar a organizar um chef privado ou outras experiências gastronómicas mediante pedido antecipado, consoante a localização, disponibilidade e condições da casa. Os serviços não estão automaticamente incluídos; peça uma proposta e preço confirmados.',
  },
  es: {
    location: 'Comprueba la localidad exacta de cada propiedad antes de reservar. Compara dormitorios, acceso a la costa y tiempos de viaje a los lugares que quieres visitar. Las alternativas regionales pueden estar fuera de la localidad.',
    pool: 'Cada alojamiento detalla sus instalaciones y ubicación. Busca vistas al mar y piscinas, confirma si son privadas o compartidas y comprueba si hay calefacción de piscina para tus fechas.',
    beach: 'Consulta la ubicación de la casa y el recorrido hasta la playa, sin asumir acceso directo. Compara dormitorios, instalaciones y aparcamiento e introduce tus fechas y número de huéspedes.',
    group: 'Compara capacidad máxima, distribución de dormitorios, comedor y ubicación exacta. Las casas fuera de la ciudad pueden requerir coche o transporte contratado. Confirma la disponibilidad y condiciones para tu grupo.',
    chef: 'Portugal Active puede ayudarte a organizar un chef privado u otras experiencias gastronómicas con antelación, según la ubicación, disponibilidad y características de la casa. Los servicios no están incluidos automáticamente; solicita una propuesta y precio confirmados.',
  },
  fr: {
    location: 'Vérifiez la localité exacte sur la page du logement avant de réserver. Comparez les chambres, l’accès à la côte et les trajets. Les alternatives régionales peuvent se trouver en dehors de la ville.',
    pool: 'Chaque page indique les équipements et l’emplacement. Recherchez les vues mer et les piscines, vérifiez si elles sont privées ou partagées et si le chauffage est disponible à vos dates.',
    beach: 'Consultez la carte du logement et le trajet jusqu’à la plage sans présumer un accès direct. Comparez les chambres, équipements et stationnement, puis indiquez vos dates et le nombre de voyageurs.',
    group: 'Comparez la capacité maximale, la disposition des chambres, les espaces repas et l’emplacement exact. Un logement hors de la ville peut nécessiter une voiture ou un transfert. Vérifiez les disponibilités et conditions pour votre groupe.',
    chef: 'Portugal Active peut aider à organiser un chef privé ou d’autres expériences gastronomiques sur demande préalable, selon le lieu, les disponibilités et les équipements de la maison. Les services ne sont pas automatiquement inclus ; demandez une proposition et un prix confirmés.',
  },
  de: {
    location: 'Prüfen Sie vor der Buchung den genauen Ort auf der jeweiligen Objektseite. Vergleichen Sie Schlafzimmer, Zugang zur Küste und Fahrzeiten zu Ihren Reisezielen. Alternativen in der Region können außerhalb des Ortes liegen.',
    pool: 'Auf jeder Objektseite finden Sie Ausstattung und Lage. Achten Sie auf Meerblick und Pools, prüfen Sie, ob diese privat oder gemeinschaftlich genutzt werden, und ob eine Poolheizung zu Ihren Reisedaten angeboten wird.',
    beach: 'Prüfen Sie die Karte und den Weg zum Strand, statt von direktem Strandzugang auszugehen. Vergleichen Sie Schlafzimmer, Ausstattung und Parkmöglichkeiten und geben Sie Reisedaten und Gästezahl ein.',
    group: 'Vergleichen Sie maximale Gästezahl, Schlafzimmeraufteilung, Essbereich und genaue Lage. Außerhalb der Stadt können ein Auto oder organisierte Transfers nötig sein. Prüfen Sie Verfügbarkeit und Bedingungen für Ihre Gruppe.',
    chef: 'Portugal Active kann auf vorherige Anfrage bei der Organisation eines Privatkochs oder anderer kulinarischer Erlebnisse helfen, je nach Lage, Verfügbarkeit und Ausstattung. Leistungen sind nicht automatisch inbegriffen; bitten Sie um ein bestätigtes Angebot mit Preis.',
  },
  it: {
    location: 'Verifica la località esatta nella scheda della casa prima di prenotare. Confronta camere, accesso alla costa e tempi di viaggio. Le alternative regionali possono trovarsi fuori dal comune.',
    pool: 'Ogni scheda indica dotazioni e posizione. Cerca piscine e vista mare, verifica se sono private o condivise e se il riscaldamento è disponibile nelle date del soggiorno.',
    beach: 'Controlla la mappa della casa e il percorso fino alla spiaggia senza presumere l’accesso diretto. Confronta camere, servizi e parcheggio e inserisci date e numero di ospiti.',
    group: 'Confronta capienza massima, disposizione delle camere, zona pranzo e posizione esatta. Fuori città potrebbe servire un’auto o un trasferimento organizzato. Verifica disponibilità e condizioni per il gruppo.',
    chef: 'Portugal Active può aiutarti a organizzare uno chef privato o altre esperienze gastronomiche su richiesta anticipata, in base a posizione, disponibilità e dotazioni della casa. I servizi non sono automaticamente inclusi: chiedi una proposta e un prezzo confermati.',
  },
  nl: {
    location: 'Controleer vóór het boeken de exacte plaats op de woningpagina. Vergelijk slaapkamers, toegang tot de kust en reistijden naar de plekken die u wilt bezoeken. Regionale alternatieven kunnen buiten de plaats zelf liggen.',
    pool: 'Op elke woningpagina staan de voorzieningen en locatie. Zoek naar zeezicht en zwembaden, controleer of ze privé of gedeeld zijn en of zwembadverwarming beschikbaar is tijdens uw verblijf.',
    beach: 'Controleer de kaart en de route naar het strand in plaats van directe toegang te verwachten. Vergelijk slaapkamers, voorzieningen en parkeergelegenheid en vul reisdata en gastenaantal in.',
    group: 'Vergelijk maximale capaciteit, indeling van slaapkamers, eetruimte en de exacte locatie. Buiten de stad kan een auto of geregeld vervoer nodig zijn. Controleer beschikbaarheid en voorwaarden voor uw groep.',
    chef: 'Portugal Active kan op voorafgaand verzoek helpen een privéchef of andere culinaire ervaringen te regelen, afhankelijk van locatie, beschikbaarheid en voorzieningen. Diensten zijn niet automatisch inbegrepen; vraag om een bevestigd voorstel en prijs.',
  },
  fi: {
    location: 'Tarkista loma-asunnon tarkka sijainti kohdesivulta ennen varaamista. Vertaile makuuhuoneita, rannalle pääsyä ja matka-aikoja. Alueelliset vaihtoehdot voivat sijaita varsinaisen kaupungin ulkopuolella.',
    pool: 'Kohdesivulla kerrotaan varusteet ja sijainti. Tarkista merinäköala ja uima-altaat, ovatko ne yksityisiä vai yhteisiä ja onko altaan lämmitys saatavilla matkasi aikana.',
    beach: 'Tarkista kohteen kartta ja kulkureitti rannalle sen sijaan, että oletat suoran rantayhteyden. Vertaile makuuhuoneita, varusteita ja pysäköintiä ja ilmoita matkustuspäivät ja vieraiden määrä.',
    group: 'Vertaile vieraskapasiteettia, makuuhuoneiden järjestelyä, ruokailutiloja ja tarkkaa sijaintia. Kaupungin ulkopuolella voi tarvita autoa tai järjestettyä kuljetusta. Tarkista ryhmän saatavuus ja varausehdot.',
    chef: 'Portugal Active voi auttaa järjestämään yksityiskokin tai muita ruokailuelämyksiä ennakkopyynnöstä sijainnin, saatavuuden ja huvilan varustelun mukaan. Palvelut eivät sisälly automaattisesti hintaan; pyydä vahvistettu tarjous ja hinta.',
  },
  sv: {
    location: 'Kontrollera husets exakta ort på objektsidan innan du bokar. Jämför sovrum, tillgång till kusten och restider till platserna du vill besöka. Regionala alternativ kan ligga utanför själva orten.',
    pool: 'På varje objektsida anges bekvämligheter och läge. Leta efter havsutsikt och pooler, kontrollera om de är privata eller delade och om poolvärme erbjuds under dina resedatum.',
    beach: 'Kontrollera husets karta och vägen till stranden i stället för att anta direkt strandåtkomst. Jämför sovrum, bekvämligheter och parkering och ange datum och antal gäster.',
    group: 'Jämför maximal gästkapacitet, sovrumsfördelning, matplats och exakt läge. Utanför staden kan bil eller ordnad transport behövas. Kontrollera tillgänglighet och villkor för gruppen.',
    chef: 'Portugal Active kan hjälpa till att ordna en privat kock eller andra matupplevelser på förfrågan i förväg, beroende på läge, tillgänglighet och husets utrustning. Tjänster ingår inte automatiskt; be om ett bekräftat förslag och pris.',
  },
};

export function destinationSearchCopy(slug: string, locale: string) {
  const language = locale.toLowerCase().split('-')[0] as Lang;
  const rows = COPY[language];
  if (!rows || !DESTINATION_SEARCH_SLUGS.includes(slug as Slug)) return undefined;
  const key = slug as Slug;
  const [heading, description, question] = rows[key];
  return { heading, description, title: `${heading} | Portugal Active`, faq: { question, answer: ANSWERS[language][KIND[key]] } };
}

/** Keep all original editorial FAQs, append one commercial answer, and use the
 *  same resulting object for visual copy, browser meta, and SSR/schema. */
export function withDestinationSearchCopy<T extends Pick<Destination, 'slug' | 'status' | 'comingSoon' | 'seoTitle' | 'seoDescription' | 'faqs'>>(destination: T, locale: string): T {
  const copy = destinationSearchCopy(destination.slug, locale);
  if (!copy || destination.comingSoon || destination.status !== 'active') return destination;
  return { ...destination, seoTitle: copy.title, seoDescription: copy.description,
    faqs: [...(destination.faqs ?? []).filter(f => f.question !== copy.faq.question), copy.faq] };
}
