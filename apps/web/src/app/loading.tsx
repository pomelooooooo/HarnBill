import { OutlineMascotLoader } from "@/components/LoadingScreen";

export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#FFFFFF]"
    >
      <OutlineMascotLoader size={144} />
    </div>
  );
}
