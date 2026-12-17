import { Link } from 'react-router';
import { homeFor, useAuth } from '../context/AuthContext.jsx';

export function NotFound() {
  const { user } = useAuth();
  return (
    <div className="notfound">
      <p className="label">Error 404</p>
      <p className="num notfound-num">A-404</p>
      <h1>This number was never issued.</h1>
      <p className="muted">The page you asked for does not exist.</p>
      <Link className="btn btn-solid" to={homeFor(user)}>
        Back to the queue
      </Link>
    </div>
  );
}
