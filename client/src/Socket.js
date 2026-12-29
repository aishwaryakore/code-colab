import {io} from 'socket.io-client';
import { getSession } from './auth';

export const initSocket = async () =>{
    const options = {
        'force new connection': true,
        reconnectionAttempts : 'Infinity',
        timeout: 10000,
        transports: ['websocket'],
        // tells the server who you are, on every connection
        auth: (send) => send({ token: getSession()?.token }),
    };
    // return io("http://localhost:5001", options);
    return io(process.env.REACT_APP_BACKEND_URL, options);
}