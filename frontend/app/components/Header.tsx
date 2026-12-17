import React from "react";
import { Link } from "react-router";
import ProgramEndedNotice from "~/components/ProgramEndedNotice";

export default function Header() {
  return (
    <header className="site-header">
      <ProgramEndedNotice />
      <Link
        to="/"
        className="site-header-brand"
      >
        <img src="/logo.png" className="hackclub-logo" alt="Hack Club" />
      </Link>
    </header>
  );
}
