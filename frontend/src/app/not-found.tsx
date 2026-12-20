import Link from "next/link";
import Icon from "@/components/Icon";
export default function NotFound() {
  return (
    <main className="main-wrapper">
      <div className="empty-state panel">
        <Icon name="search" size={30} />
        <h1>This page wandered off</h1>
        <p>The review or page you are looking for does not exist.</p>
        <Link className="button button-primary" href="/">
          Back to overview
          <Icon name="arrow" size={16} />
        </Link>
      </div>
    </main>
  );
}
