import { mount } from 'svelte';
import JourneySimulator from './JourneySimulator.svelte';

const target = document.getElementById('journey-simulator-app');
if (target) mount(JourneySimulator, { target });
