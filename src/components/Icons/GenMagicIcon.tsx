import React from "react"

export const GenMagicIcon = React.forwardRef<
  SVGSVGElement,
  React.SVGProps<SVGSVGElement>
>((props, ref) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      fill="none"
      ref={ref}
      {...props}>
      <rect width="128" height="128" rx="28" fill="#1D74F5" fillOpacity="0.12" />
      <path d="M64 57 C69 48 74 35 74 24 A10 10 0 1 0 54 24 C54 35 59 48 64 57 Z" fill="#1D74F5" transform="rotate(0 64 64)" />
      <path d="M64 57 C69 48 74 35 74 24 A10 10 0 1 0 54 24 C54 35 59 48 64 57 Z" fill="#1D74F5" transform="rotate(72 64 64)" />
      <path d="M64 57 C69 48 74 35 74 24 A10 10 0 1 0 54 24 C54 35 59 48 64 57 Z" fill="#1D74F5" transform="rotate(144 64 64)" />
      <path d="M64 57 C69 48 74 35 74 24 A10 10 0 1 0 54 24 C54 35 59 48 64 57 Z" fill="#1D74F5" transform="rotate(216 64 64)" />
      <path d="M64 57 C69 48 74 35 74 24 A10 10 0 1 0 54 24 C54 35 59 48 64 57 Z" fill="#1D74F5" transform="rotate(288 64 64)" />
    </svg>
  )
})

GenMagicIcon.displayName = "GenMagicIcon"
