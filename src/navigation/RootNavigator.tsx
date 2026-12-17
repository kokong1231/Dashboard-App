import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import SplashScreen from '@/screens/SplashScreen';
import DashboardScreen from '@/screens/DashboardScreen';
import WebViewScreen from '@/screens/WebViewScreen';
import PetChatScreen from '@/screens/PetChatScreen';
import { COLORS } from '@/theme';

export type RootStackParamList = {
  Splash: undefined;
  Home: undefined;
  PetChat: undefined;
  WebView: { url: string; title: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function RootNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="Splash"
        screenOptions={{
          headerShown: false,
          animation: 'none',
          // 스플래시가 페이드아웃될 때 기본(밝은 회색) 배경이 비치지 않도록
          contentStyle: { backgroundColor: COLORS.background },
        }}
      >
        <Stack.Screen name="Splash" component={SplashScreen} />
        <Stack.Screen name="Home" component={DashboardScreen} />
        <Stack.Screen name="WebView" component={WebViewScreen} />
        <Stack.Screen name="PetChat" component={PetChatScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
