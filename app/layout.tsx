import "./globals.css";
export const metadata = {
  title: "Sequence • Online multiplayer",
  description: "Invite friends to a private table for 2–12 players.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
