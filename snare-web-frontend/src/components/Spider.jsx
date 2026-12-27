import { forwardRef } from 'react'

// drawn around 0,0 with the thread coming out of the top
const Spider = forwardRef(function Spider({ asleep }, ref) {
  return (
    <g ref={ref} className="spider">
      <g className="legs">
        <path d="M-10-5Q-19-17-27-5" /><path d="M-12 0Q-25-7-30 7" /><path d="M-12 5Q-25 5-26 18" /><path d="M-8 9Q-18 14-16 25" />
        <path d="M10-5Q20-16 27-3" /><path d="M12 0Q26-6 30 8" /><path d="M12 5Q24 6 25 19" /><path d="M8 9Q17 15 14 26" />
      </g>
      <path className="body" d="M0-15C10-15 16-8 16 1 16 11 9 16 0 16-9 16-16 11-16 1-16-7-10-15 0-15Z" />
      {asleep
        ? <g className="shut"><path d="M-10 5q3.5 3 7 0" /><path d="M3 5.5q3.5 3 7 0" /></g>
        : <g className="eyes"><circle cx="-6.5" cy="4" r="3.2" /><circle cx="6" cy="4.6" r="3.2" /></g>}
    </g>
  )
})

export default Spider
