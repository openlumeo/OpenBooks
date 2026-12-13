const bookingUrl = "https://cal.com/sohom-lumeo/lumeo-introduction";

export function FirmCall({ className = "btn btn-secondary-landing" }: { className?: string }) {
  return (
    <a className={className} href={bookingUrl} target="_blank" rel="noopener noreferrer">
      Book a deployment call
    </a>
  );
}
