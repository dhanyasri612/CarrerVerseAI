import React from "react";
import cyraRobotImg from "../../assets/cyra-auth-robot.jpg";
import CareerVerseLogo from "../CareerVerseLogo";

/**
 * Official CareerVerse AI orbital gradient brand mark.
 */
export function CareerVerseLogoMark({ size = 34 }) {
  return <CareerVerseLogo size={size} />;
}

/**
 * High-resolution 3D-rendered Cyra robot illustration positioned so its
 * upper and lower articulated hands naturally support the glassmorphism card.
 */
export function AuthRobotScene() {
  return (
    <div className="cv-auth2-robot-wrap" aria-hidden="true">
      <img
        src={cyraRobotImg}
        alt=""
        className="cv-auth2-robot-img"
        loading="eager"
        decoding="async"
      />
    </div>
  );
}
