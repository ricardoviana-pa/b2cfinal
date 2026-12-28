import React, { useRef, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { withEditorialTrip } from '@shared/editorialTripContext';
import { journalLocale } from '@shared/journal';

const labels: Record<string, {cta:string; title:string; subtitle:string; close:string; prev:string; next:string}> = {
  "pt": {
    "cta": "Consultar disponibilidade",
    "title": "Veja mais de perto",
    "subtitle": "Explore as casas desta história. Selecione uma fotografia para a ampliar.",
    "close": "Fechar",
    "prev": "Anterior",
    "next": "Seguinte"
  },
  "es": {
    "cta": "Consultar disponibilidad",
    "title": "Descubre las casas de cerca",
    "subtitle": "Explora las casas de esta historia. Selecciona una fotografía para ampliarla.",
    "close": "Cerrar",
    "prev": "Anterior",
    "next": "Siguiente"
  },
  "fr": {
    "cta": "Vérifier la disponibilité",
    "title": "Découvrez les villas de plus près",
    "subtitle": "Explorez les maisons de cet article. Sélectionnez une photo pour l’agrandir.",
    "close": "Fermer",
    "prev": "Précédente",
    "next": "Suivante"
  },
  "de": {
    "cta": "Verfügbarkeit prüfen",
    "title": "Die Villen aus der Nähe",
    "subtitle": "Entdecken Sie die Häuser aus diesem Artikel. Wählen Sie ein Foto zum Vergrößern.",
    "close": "Schließen",
    "prev": "Zurück",
    "next": "Weiter"
  },
  "it": {
    "cta": "Verifica disponibilità",
    "title": "Scopri le ville da vicino",
    "subtitle": "Esplora le case di questo articolo. Seleziona una foto per ingrandirla.",
    "close": "Chiudi",
    "prev": "Precedente",
    "next": "Successiva"
  },
  "nl": {
    "cta": "Beschikbaarheid bekijken",
    "title": "Bekijk de villa’s van dichtbij",
    "subtitle": "Ontdek de huizen uit dit verhaal. Selecteer een foto om deze te vergroten.",
    "close": "Sluiten",
    "prev": "Vorige",
    "next": "Volgende"
  },
  "fi": {
    "cta": "Tarkista saatavuus",
    "title": "Tutustu huviloihin lähemmin",
    "subtitle": "Tutustu artikkelin koteihin. Suurenna kuva valitsemalla se.",
    "close": "Sulje",
    "prev": "Edellinen",
    "next": "Seuraava"
  },
  "sv": {
    "cta": "Kontrollera tillgänglighet",
    "title": "Se villorna på nära håll",
    "subtitle": "Utforska husen i artikeln. Välj ett foto för att förstora det.",
    "close": "Stäng",
    "prev": "Föregående",
    "next": "Nästa"
  },
  "en": {
    "cta": "Check availability",
    "title": "Take a closer look",
    "subtitle": "Explore the homes featured in this story. Select a photograph to see more.",
    "close": "Close",
    "prev": "Previous",
    "next": "Next"
  }
};
const galleries: Record<string, {name:string;region:string;href:string;photos:string[]}[]> = {
  "easter-holidays-portugal-2027": [
    {
      "name": "Hábitos Lodge",
      "region": "Viana do Castelo",
      "href": "/homes/habito-s-lodge-by-portugalactive-5min-beach-town-1e8cd6",
      "photos": [
        "/journal/easter-holidays-portugal-2027/habitos-1.jpg",
        "/journal/easter-holidays-portugal-2027/habitos-2.jpg",
        "/journal/easter-holidays-portugal-2027/habitos-3.jpg"
      ]
    },
    {
      "name": "Abreu Retreat Palace",
      "region": "Famalicão",
      "href": "/homes/abreu-retreat-palace-luxury-elegance-leisure-e914e2",
      "photos": [
        "/journal/easter-holidays-portugal-2027/abreu-1.jpg",
        "/journal/easter-holidays-portugal-2027/abreu-2.jpg",
        "/journal/easter-holidays-portugal-2027/abreu.webp"
      ]
    },
    {
      "name": "Guincho Ocean-View Villa",
      "region": "Cascais",
      "href": "/homes/cascais-guincho-6-bedroom-villa-ocean-view",
      "photos": [
        "/journal/easter-holidays-portugal-2027/guincho-1.jpg",
        "/journal/easter-holidays-portugal-2027/guincho-2.jpg",
        "/journal/easter-holidays-portugal-2027/guincho-3.jpg"
      ]
    }
  ],
  "beach-villa-holidays-portugal-2027": [
    {
      "name": "São Julião Retreat",
      "region": "Minho",
      "href": "/homes/s-o-juli-o-retreat-pool-jacuzzi-garden-escape-743511",
      "photos": [
        "/journal/beach-villa-holidays-portugal-2027/sao-juliao-1.jpg",
        "/journal/beach-villa-holidays-portugal-2027/sao-juliao-2.jpg",
        "/journal/beach-villa-holidays-portugal-2027/sao-juliao-3.jpg"
      ]
    },
    {
      "name": "Estoril Beachfront Villa",
      "region": "Estoril",
      "href": "/homes/estoril-8-bedroom-beachfront-villa",
      "photos": [
        "/journal/beach-villa-holidays-portugal-2027/estoril-1.jpg",
        "/journal/beach-villa-holidays-portugal-2027/estoril-2.jpg",
        "/journal/beach-villa-holidays-portugal-2027/estoril-3.jpg"
      ]
    },
    {
      "name": "Carvalhal Contemporary Villa",
      "region": "Comporta",
      "href": "/homes/comporta-carvalhal-4-bedroom-villa-heated-pool",
      "photos": [
        "/journal/beach-villa-holidays-portugal-2027/carvalhal-1.jpg",
        "/journal/beach-villa-holidays-portugal-2027/carvalhal-2.jpg",
        "/journal/beach-villa-holidays-portugal-2027/carvalhal-3.jpg"
      ]
    },
    {
      "name": "Burgau Clifftop Villa",
      "region": "Algarve",
      "href": "/homes/burgau-5-bedroom-clifftop-villa-sea-view",
      "photos": [
        "/journal/beach-villa-holidays-portugal-2027/burgau-1.jpg",
        "/journal/beach-villa-holidays-portugal-2027/burgau-2.jpg",
        "/journal/beach-villa-holidays-portugal-2027/burgau-3.jpg"
      ]
    }
  ]
};
export const hasEditorialGallery = (slug: string) => Boolean(galleries[slug]);

export default function EditorialGallery({slug, language, onHome}: {slug:string;language:string;onHome:(path:string)=>void}) {
  const search=useSearch();
  const homes=galleries[slug] || [];
  const label=labels[journalLocale(language)] || labels.en;
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement|null>(null);
  const [selected,setSelected]=useState<{home:number;photo:number}|null>(null);
  const home=selected ? homes[selected.home] : undefined;
  const move=(delta:number)=>setSelected(current=>current ? {...current,photo:(current.photo+delta+homes[current.home].photos.length)%homes[current.home].photos.length} : null);
  if (!homes.length) return null;
  return <section className="mt-14 border-t border-[#E8E4DC] pt-10" aria-label={label.title}>
    <h2 className="text-center font-display text-3xl mb-3">{label.title}</h2>
    <p className="text-center text-pa-stone mb-8">{label.subtitle}</p>
    <div className="space-y-8">
      {homes.map((item,homeIndex)=><div key={item.href} className="border-b border-[#E8E4DC] pb-5">
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          {item.photos.map((src,i)=><button type="button" key={src}
            className="aspect-[4/3] overflow-hidden bg-[#F5F1EB] cursor-zoom-in focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            aria-label={item.name+' — '+(i+1)+' / '+item.photos.length}
            onClick={e=>{trigger.current=e.currentTarget;setSelected({home:homeIndex,photo:i});dialog.current?.showModal();}}>
            <img src={src} alt={item.name+' — '+item.region+' ('+(i+1)+')'} width={1000} height={670} loading="lazy" decoding="async" className="w-full h-full object-cover"/>
          </button>)}
        </div>
        <h3 className="font-display text-2xl mt-4 mb-1">{item.name}</h3>
        <p className="text-sm text-pa-stone mb-2">{item.region}</p>
        <Link href={withEditorialTrip(item.href,search)} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium underline underline-offset-4" onClick={()=>onHome(item.href)}>{label.cta}<span aria-hidden="true">↗</span></Link>
      </div>)}
    </div>
    <dialog ref={dialog} aria-label={home?.name || label.title}
      className="fixed inset-0 m-auto max-w-[94vw] w-[1000px] max-h-[92vh] overflow-auto p-4 bg-[#FAFAF7] text-[#1A1A18] backdrop:bg-black/80"
      onClose={()=>{setSelected(null);trigger.current?.focus();}}
      onKeyDown={e=>{if(e.key==='ArrowLeft'){e.preventDefault();move(-1);} if(e.key==='ArrowRight'){e.preventDefault();move(1);}}}>
      <div className="flex items-center justify-between gap-3 mb-3"><strong>{home?.name}</strong><button type="button" onClick={()=>dialog.current?.close()} aria-label={label.close} className="min-w-11 min-h-11 border">×</button></div>
      {home && selected && <>
        <img src={home.photos[selected.photo]} alt={home.name+' — '+(selected.photo+1)} className="w-full max-h-[68vh] object-contain bg-[#1A1A18]"/>
        <div className="flex items-center justify-between flex-wrap gap-3 mt-3">
          <div className="flex items-center gap-3"><button type="button" aria-label={label.prev} onClick={()=>move(-1)} className="min-w-11 min-h-11 border">←</button><span aria-live="polite">{selected.photo+1} / {home.photos.length}</span><button type="button" aria-label={label.next} onClick={()=>move(1)} className="min-w-11 min-h-11 border">→</button></div>
          <Link href={withEditorialTrip(home.href,search)} className="underline underline-offset-4" onClick={()=>{onHome(home.href);dialog.current?.close();}}>{label.cta} ↗</Link>
        </div>
      </>}
    </dialog>
  </section>;
}
