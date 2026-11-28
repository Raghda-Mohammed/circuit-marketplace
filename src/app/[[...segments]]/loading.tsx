import { LoaderCircle } from "lucide-react";

export default function Loading() {
  return <div className="route-loading" role="status" aria-label="Loading"><LoaderCircle className="loading-wheel" size={27} strokeWidth={1.6}/></div>;
}
