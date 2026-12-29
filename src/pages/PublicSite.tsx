import { lazy, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
const ContactPage = lazy(() => import('./ContactPage').then(m => ({ default: m.ContactPage })));
const HomePage = lazy(() => import('./HomePage').then(m => ({ default: m.HomePage })));

export const PublicSite = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const goHome = () => navigate('/');
  const goContact = () => navigate('/contact');
  const goSignIn = () => navigate('/login');

  return <Suspense fallback={<div role="status" className="p-8 text-center">Loading…</div>}>{location.pathname === '/contact'
    ? <ContactPage onHome={goHome} onSignIn={goSignIn} />
    : <HomePage onContact={goContact} onSignIn={goSignIn} />}</Suspense>;
};
