import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { Button } from '@/components/ui/button';

/** Shown when a route fails to render or does not exist. Never shows stack traces. */
export function RouteError() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <div className="mx-auto flex max-w-xl flex-col items-start gap-4 px-4 py-24 sm:px-6">
      <p className="text-sm font-medium text-primary">{notFound ? '404' : 'Error'}</p>
      <h1 className="text-3xl font-semibold tracking-tight">
        {notFound ? 'This page does not exist' : 'Something went wrong'}
      </h1>
      <p className="text-muted-foreground">
        {notFound
          ? 'The link may be wrong or the page may have moved.'
          : 'The page failed to load. Please try again in a moment.'}
      </p>
      <Button asChild>
        <Link to="/">Back to home</Link>
      </Button>
    </div>
  );
}
