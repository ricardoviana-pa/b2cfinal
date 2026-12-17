/* ==========================================================================
   PROPERTY GROUP NOTICES — what a guest must not have to dig for when a
   listing belongs to a multi-unit group (config/propertyGroups.ts):

   · on a UNIT's page and in its checkout: the booking covers that unit
     only, not the whole property — with the link to the whole property;
   · on every page of a group that hosts third-party events: the owner's
     notice, which sat under "Read more" (and was missing in English).

   Dec 2026: a guest booked the seven-bedroom manor at Quinta de Parada do
   Vez and took it for the nine-bedroom estate. Nothing on the manor's page
   or in the checkout said it was one house of two.
   ========================================================================== */

import { Link } from 'wouter';
import { useTranslation } from 'react-i18next';
import { CalendarClock, Home } from 'lucide-react';
import { countVars } from '@/lib/plural';
import { cn } from '@/lib/utils';
import { getGroupOfChildUnit, getGroupOfListing } from '@/config/propertyGroups';

interface UnitFactsInput {
  bedrooms?: number | null;
  maxGuests?: number | null;
}

/** "7 Bedrooms · 19 Guests", in the words of the facts strip. */
function useUnitFacts({ bedrooms, maxGuests }: UnitFactsInput): string {
  const { t, i18n } = useTranslation();
  const parts: string[] = [];
  if (Number(bedrooms) > 0) parts.push(t('seoMeta.bedroomCount', countVars(Number(bedrooms), i18n.language)));
  if (Number(maxGuests) > 0) parts.push(t('seoMeta.guestCount', countVars(Number(maxGuests), i18n.language)));
  return parts.join(' · ');
}

interface Props extends UnitFactsInput {
  guestyId?: string | null;
  /** The name the page shows for this listing. */
  name: string;
  /** The visitor's dates, kept on the link to the whole property. */
  checkin?: string;
  checkout?: string;
  guests?: number;
  className?: string;
}

/** The notices block of a property page. Renders nothing for a listing that
 *  is neither a unit of a group nor in a group with standing notices. */
export default function PropertyGroupNotices({ guestyId, name, bedrooms, maxGuests, checkin, checkout, guests, className }: Props) {
  const { t } = useTranslation();
  const facts = useUnitFacts({ bedrooms, maxGuests });
  const parentGroup = getGroupOfChildUnit(guestyId);
  const eventsNotice = !!getGroupOfListing(guestyId)?.notices?.includes('thirdPartyEvents');
  if (!parentGroup && !eventsNotice) return null;

  const search = new URLSearchParams();
  if (checkin) search.set('checkin', checkin);
  if (checkout) search.set('checkout', checkout);
  if (guests) search.set('guests', String(guests));
  const qs = search.toString() ? `?${search.toString()}` : '';

  const row = 'flex items-start gap-2.5 body-sm leading-snug text-pa-dark';
  const icon = 'text-pa-gold-aa shrink-0 mt-px';

  return (
    <ul className={cn('space-y-3', className)} data-testid="property-group-notices">
      {parentGroup && (
        <li className={row}>
          <Home size={18} strokeWidth={1.5} className={icon} aria-hidden="true" />
          <span className="min-w-0">
            <span className="font-medium">{parentGroup.name}.</span>{' '}
            {t('property.unitOnly', { name, facts })}{' '}
            <Link
              href={`/homes/${parentGroup.parentSlug}${qs}`}
              className="text-pa-gold-aa underline underline-offset-2 hover:text-pa-dark"
            >
              {t('property.viewWholeProperty')}
            </Link>
          </span>
        </li>
      )}
      {eventsNotice && (
        <li className={row}>
          <CalendarClock size={18} strokeWidth={1.5} className={icon} aria-hidden="true" />
          <span className="min-w-0">{t('property.noticeThirdPartyEvents')}</span>
        </li>
      )}
    </ul>
  );
}

/** The checkout's one line under the house name: what this booking holds and
 *  that the rest of the property is not part of it. Bedrooms only — the
 *  house's capacity ("19 Guests") beside the party's own "14 guests" on the
 *  next line read as a second, conflicting guest count. Null unless the
 *  listing is a unit of a group and its bedrooms are known. */
export function UnitOnlyLine({ guestyId, bedrooms, className }: { guestyId?: string | null; bedrooms?: number | null; className?: string }) {
  const { t } = useTranslation();
  const facts = useUnitFacts({ bedrooms });
  const parentGroup = getGroupOfChildUnit(guestyId);
  if (!parentGroup || !facts) return null;
  return (
    <p className={className} data-testid="checkout-unit-only">
      {t('property.unitOnlyShort', { facts, group: parentGroup.name })}
    </p>
  );
}
