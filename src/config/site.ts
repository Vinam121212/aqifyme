export const SITE = {
  name: 'AQIfyMe',
  tagline: 'Verified air quality, made for you',
  description:
    'Live air quality for Delhi NCR, Indian cities and the world: AQI corrected with nearby stations, a 4-day forecast and plain explanations.',
  url: 'https://aqifyme.vercel.app',
  owner: 'Vinam Jain',
  email: 'vinamjain1212@gmail.com',
  /** The owner's UPI ID (e.g. name@hsbc). Empty until supplied: the Supporter button then reads "UPI coming soon". */
  upiId: '',
  country: 'India',
} as const;

export const FOOTER_LINKS = [
  { href: '/about', label: 'About' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/cookies', label: 'Cookies' },
  { href: '/refunds', label: 'Refunds' },
  { href: '/accessibility', label: 'Accessibility' },
  { href: '/contact', label: 'Contact' },
] as const;
