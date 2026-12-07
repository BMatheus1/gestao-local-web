import { Link, type LinkProps } from "react-router-dom";
import { Button } from "./ui/button";

export default function ActionLink({primary=false, ...props}: LinkProps & {primary?:boolean}) {
  return <Button asChild variant={primary ? "default" : "outline"}><Link {...props}/></Button>;
}
