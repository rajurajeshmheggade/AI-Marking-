import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

const NotFound = () => (
  <div className="min-h-screen flex flex-col items-center justify-center gap-4">
    <h1 className="text-4xl font-bold">404</h1>
    <p className="text-muted-foreground">The page you requested could not be found.</p>
    <Link to="/login">
      <Button>Back to Sign In</Button>
    </Link>
  </div>
);

export default NotFound;
