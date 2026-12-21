import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { homePath } from '../../lib/format';

export function NotFoundPage() {
  const { user } = useAuth();
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <div className="mb-4 rounded-full bg-slate-100 p-4 text-slate-400">
        <Compass className="h-8 w-8" />
      </div>
      <h1 className="text-2xl font-semibold text-slate-900">Page not found</h1>
      <p className="mt-2 max-w-md text-sm text-slate-500">The page you are looking for does not exist, or you do not have access to it.</p>
      <Link to={user ? homePath(user.role) : '/login'} className="mt-6 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
        {user ? 'Back to dashboard' : 'Go to sign in'}
      </Link>
    </div>
  );
}
