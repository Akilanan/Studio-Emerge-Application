import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { HeroGeometric } from '@/components/ui/shape-landing-hero';

export function LandingPage() {
  return (
    <HeroGeometric
      badge="Detailer Performance Tracker"
      title1="Performance,"
      title2="Measured."
      description="Log shop-drawing evaluations in seconds, auto-score every KRA, and roll 15-day periods up into a clear yearly performance score."
    >
      <Link
        to="/login"
        className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-medium text-[#030303] shadow-lg transition-colors hover:bg-white/90"
      >
        Sign in to your account <ArrowRight className="h-4 w-4" />
      </Link>
    </HeroGeometric>
  );
}
